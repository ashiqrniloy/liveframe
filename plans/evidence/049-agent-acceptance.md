# Plan 049 Task 11: agent acceptance on the 0.5.0 paths

The run used checkout `50726ee` plus Task 11's changes to `scripts/agent-acceptance/`. All four packages were
installed from staged `file:` archives. The archives still carry the checkout's `0.4.1` manifest version, because
Task 12 owns the bump. The host is `prepare.ts`'s demo-shaped host:

- `starter.ui@2` plus two host primitives: `multiSelect`, an array carry, and `rowPicker`, a selection carry.
- `quickjsRunner()` for rendering, with every runner call logged.
- `tasks.archive`, a confirm-required, irreversible action that takes a selection.
- `GET /debug/log`, the operator's record of every `dispatch` call, every runner call and the host events.
- An MCP config without a runner, a `stored/` directory with one bad document, and no browser client.

One agent started without inherited conversation. It was allowed to read only:

- the READMEs, `docs/` and `.d.ts` files inside `node_modules/@arnilo/*`;
- the host's own files.

It used the CLI, `liveframe mcp` through `mcp-session.ts`, and Playwright Chromium. The raw calls, captures, logs and
scripts are local under `evidence/049-agent-acceptance/`.

| Path | LF items | Result |
| --- | --- | --- |
| 1. Authoring | LF-26, LF-43, LF-45, LF-51, LF-48 | Pass |
| 2. Stored documents | LF-63 | Pass. No migration heading was reported (F3). |
| 3. Install and pin | LF-19 | Pass |
| 4. Browser client | LF-62, LF-28, LF-42, LF-22, LF-23 | Pass, with findings F1 and F2 |

No LF item of these paths was declined, so no step was dropped.

## 1. Authoring

**The runner.** The prepared config made `liveframe mcp ./mcp.config.ts` exit 2 with `invalid-document` at `/runner`.
The message named both options and the exact `quickjsRunner` line. The agent added
`runner: await quickjsRunner()` and did not use `trustDrafts`.

**The widget.** `agent.tasks@1.0.0` on `starter.ui@2`. Its manifest:

- reads `tasks.page`;
- offers `tasks.claim` and `tasks.archive`;
- sets `navigate: true`;
- holds local `picked`, built with `selectionSchema(str({ maxLength: 32 }), 16)`, which matches the capability's
  `rows` argument;
- holds local `starred`, an array of distinct strings (`maxItems: 16`, `uniqueItems: true`).

Its TSX uses:

- `position="relative"`, new in 0.5.0;
- the declared icons `check`, `plus`, `arrow-right` and `close`;
- `local.toggle("starred", id)` and `ex.contains` / `ex.len` over the array;
- a `tasks.claim` with a `resultKey` per task;
- ``navigate(`/tasks/${id}`)``;
- `<RowPicker onSelectionChange={local.set("picked")}>`;
- an Archive button: `action("tasks.archive", {}, { fromLocal: { rows: "picked" } })`.

| MCP call | Result |
| --- | --- |
| `generated_types` | TSX types and digest saved |
| `pack_draft` | `sha256-6b6571f4246b7e93ea912821c9f6791c3a911fc7f306182297e035b7e40fe409` |
| `render_scenarios`, all | `ready` passed with 22 nodes; `empty` passed with 8 |
| `render_scenarios`, `ready` | The tree carries `position: relative`, `setLocal` with `op: toggle`, `navigate /tasks/t1` and the archive `fromLocal` |
| `capture_preview`, `widths: [360]` | Six cells (two scenarios × three themes), every one with `errors: []` |
| `pack_draft` and `render_scenarios` with `<Icon name="chek">` | Packs. The render is refused: `invalid-prop` at `/root/title/icon/props/name`, "Expected a declared icon name (nearest: check)". The generated types also reject the name. |

## 2. Stored documents

The host builds its catalog in code, so the agent wrote it to a file first (F4). Then it ran:

`liveframe check stored --catalog agent/catalog.json --capabilities capabilities.json`

- The first run exited 1. `placements/pinned.json` failed with `invalid-document` at `/widget/hash`: "Expected a string
  matching ^sha256-[0-9a-f]{64}$". No migration heading was reported, because no register entry lists `documents` (F3).
- The agent took the fix from the pointer and the LF-19 row. It set the pin to the hash of `hello@1.0.0`, packed the way
  `POST /widgets` packs it.
- The re-run reported `3 files, 0 failed` and exited 0.

## 3. Install and pin

| Step | Observed |
| --- | --- |
| `POST /widgets` with the MCP draft | 201. The hash equals the MCP pack hash. |
| `PUT /placements/board` with `widget.hash` set to that hash | 200. The stored placement keeps `hash`. |
| `GET /surfaces/board` | 200, revision 1 |
| Overwrite `.data/packages/agent%2Etasks/1%2E0%2E0.json` with a modified pack of the same id and version (`sha256-62e7de59…`) | — |
| `GET /surfaces/board` | 404, `hash-mismatch` at `/widget/hash`. Host events: `session-unrevivable`, then `load-failed`. `runnerCalls` stayed at one entry, and none carried the swapped hash. |
| Contrast: an unpinned placement of the same id and version | The swapped package rendered ("SWAPPED board"). Only the pin catches a swap. |
| Restore the original package | Both placements render the original again. |

## 4. Browser client

The agent wrote `client.tsx` on `createTransport`:

- `validator` returns `validatorFor(manifest)`, the same object `<Surface>` receives.
- `send` posts `{ intent, origin, accepted }` and passes each NDJSON frame to `transport.receive`.
- `request` calls `GET /surfaces/:id`.
- `<Surface>` gets the transport's `onIntent`, an `onNavigate` that calls `history.pushState`, and `onEvent`.
- `confirm` is passed only when the URL holds `?confirm=1`.

The host is `createSession` over `memoryServedStore()`, with claims in `fileStore`. Claims take 600 ms.

| Check | Observed |
| --- | --- |
| Two Claim clicks back to back (LF-42) | Both tasks show "Owned by ada". `/debug/log` holds two `tasks.claim` dispatches (t1, t2) and no `emit-dropped`. |
| `navigate` (LF-48) | `onNavigate("/tasks/t1")` ran, with no network request and no dispatch. A navigate posted to the host was 400, `invalid-prop` at `/type`. |
| Archive on a surface without `confirm` (LF-22) | `emit-rejected` (`no-confirm`). No POST, no dispatch. |
| Archive posted to the host without `confirmed`, with a fresh `intentId` | `intent-refused` (`unconfirmed`). HTTP 200 with an empty patch, no dispatch. |
| `?confirm=1`, pick t4, Archive, accept the dialog | The dialog read "tasks.archive cannot be undone. Continue?". The origin carried `confirmed: true` and an `intentId`. Exactly one dispatch: `{ rows: { mode: "include", keys: ["t4"] } }`. |
| The browser's exact body posted again (LF-23) | 409 `version-conflict` at `/origin/revision` (`stale`). Still one dispatch. |
| Probe: the same body and `intentId`, with the origin moved to the current revision | Dispatched again (F2). |
| Probe: the `docs/demo-agent.md` intent body, which has no `intentId` | Refused: `/origin/intentId`, "Intent id required". HTTP 200, no dispatch (F5). |

**Law 4.**

- The MCP transcript holds only discovery, pack, render and capture calls. No MCP tool dispatched anything.
- The swapped package never reached the runner.
- The unconfirmed archive never reached `dispatch`.
- The operator log's final dispatches are `claim t1`, `claim t2`, `archive [t4]`, and a second `archive [t4]` from
  the F2 probe only.

## Findings for the owner

Task 13's readiness review disposes of each finding.

- **F1, a host defect: a restart turned every intent into `duplicate`. Fixed in Task 11a.**
  - Cause:
    - `fileStore` keeps a placement's intent claims on disk, with the revision they were made at.
    - The demo host's `memoryServedStore()` restarts revisions at 1.
    - `claim` (`src/store/claims.ts:13`) refuses a claim at an older revision.
    - `handleIntent` reports that refusal as `duplicate` (`src/host/intent.ts:273-274`).
  - Effect: after a restart, every new intent is refused until the served revision passes the stored one. The agent
    cleared `.data/claims/` to finish the run.
  - The same pairing is in `examples/demo-host/server.ts:134`.
  - Neither LF-28 in `docs/adopters-0.5.md` nor `docs/host.md` warns that served revisions must outlive claims, or that
    `duplicate` also covers "older revision".
- **F2, docs: "at most once" holds within one revision. Fixed in Task 11b** (wording in the spec and docs; the demo's
  `dispatch` keeps results by `idempotencyKey`).
  - LF-23 says the same intent posted twice "dispatches at most once".
  - A claim at a newer revision starts a fresh list (`src/store/claims.ts:12`). So the same `intentId` with its origin
    moved to the current revision dispatches again.
  - Only `IntentContext.idempotencyKey` guards across revisions, and the demo's `dispatch` ignores it.
  - The row's limit column says "newest revision only", but not what follows from it.
- **F3, by design but unexplained: `liveframe check` names no heading in 0.5.0. Explained in Task 11c** (the docs now
  say what a failure without a heading means and where a pin's hash comes from).
  - No register entry lists `documents`, and `liveframe migrate` prints "nothing to migrate".
  - The failure gave only the pointer. The agent linked `/widget/hash` to LF-19 itself.
  - No doc says how to compute a package hash for a hand-written pin.
- **F4, docs: `liveframe check` needs catalog and capabilities files.** It needs them even to check a theme. No doc
  says how to write the file when the catalog is built in code. **Documented in Task 11d.** Open for Task 13: without
  the flags, a style record passes on its own fields and its theme body goes unchecked, while a bare theme fails.
- **F5, docs: `docs/demo-agent.md` is out of date for 0.5. Fixed in Task 11e.**
  - It names `workerRunner`.
  - Its intent body has no `intentId`, `confirmed` or `accepted`, so the host now refuses it.
  - It says a forged or unoffered intent is 400. Refusals recorded as `intent-refused` answer 200 with a frame.
- **F6, docs: the first `liveframe mcp` config in `docs/mcp.md` uses `workerRunner()`. Fixed in Task 11f.** That passes the LF-26 check
  while still running drafts with the server's permissions. The isolated example comes later.
- **F7, CLI: usage text shows only `gen`. Fixed in Task 11g.** `liveframe` with no arguments or bad ones never lists `mcp`, `check`,
  `migrate` or `preview`.
- **F8, docs: `capture_preview` widths are hard to discover.** An undeclared width is `unknown-name` at `""`, and the
  tool cannot list the page's widths before a capture. Proposed for Task 13: in 0.5.x, a message that lists the
  declared widths, with the kind and pointer unchanged; a way to list widths before a capture belongs with plan 055.
- **F9, minor.**
  - `pack_draft` accepts an undeclared icon; only the render refuses it. Proposed for Task 13: by design, since packing
    checks the package and rendering checks the tree, and the generated types already refuse the name. One sentence
    in `docs/mcp.md` would say so.
  - The digest's Intents section leaves out `setLocal` / `op`, `fromLocal` and `local`. **By design:** the agent asked
    for the digest without `local`, and `generated_types` says to pass `local` for `when`, `bind` and the local
    intents (`digestWriting` in `src/sdk/gen.ts`). With no local keys those intents cannot be used, so listing them
    would invite element JSON the host refuses. No change.

## Reproduce

```sh
timeout 900 bun scripts/agent-acceptance/prepare.ts --out <empty-dir-outside-repo>
cd <out>/host
# The agent's edits: copy mcp.config.ts, client.tsx, stored/ and agent/ from evidence/049-agent-acceptance/.
sh agent/host.sh start                           # bun server.ts on :3300; claims take 600 ms
timeout 300 bun mcp-session.ts agent/calls.json --out agent/captures --transcript agent/transcript.jsonl
timeout 60 ./node_modules/.bin/liveframe check stored --catalog agent/catalog.json --capabilities capabilities.json
timeout 60 bun agent/swap.ts swap && curl -s localhost:3300/surfaces/board; timeout 60 bun agent/swap.ts restore
timeout 180 bun agent/browser.ts                 # writes agent/browser-result.json
curl -s localhost:3300/debug/log
```

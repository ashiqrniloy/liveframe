# A streamed surface end to end (plan 046 Task 7, LF-36)

The loop of `docs/sdk.md` "Draw agent JSON while it streams", run from the guide's own text, with its client:
host `streamElements`, `take()` and the stream's own patch, `JSON.stringify`; client `JSON.parse`,
`validatePatched` against the tree the client accepted (the first update is the whole tree), and
`createSurfaceCore().accept`. Both sides run in one process, and the total is their sum.

Regenerate:

```sh
timeout 600 bun --conditions liveframe:source bench/stream-e2e.bench.ts
```

## Inputs

- `streamLoopDocument(rows)` (`src/__tests__/fixtures/stream-loop.ts`): a stack holding a title text and a stack
  of `rows` text rows, so `rows + 3` nodes. It is the shape of the request's reproduction and of plan 042's
  baseline (`042-stream-loop-baseline.md`), so the rows compare. 4,003 nodes are 229,954 characters.
- 4-character chunks, fed as fast as the host reads them.
- The guide's clock is replaced by one counted in the text, so no figure depends on the host's load:
  - **everyChange**: every push is a new frame, so each push that reports a change is taken and sent.
  - **perFrame**: one frame per 1,024 characters, about one 16 ms frame of a 64 KB/s source.
- "Sent" sums the JSON text of every message over the document's length.
- Each run asserts the client ends on the root `renderElements` gives the whole text.

## Gates

At 4,003 nodes, on the per-frame row only: total under 500 ms, sent under 2.5 times the document.

The every-change row was to be gated under 500 ms too. It is recorded instead, by the owner's choice
(2026-11-29). Each of its 4,002 updates still does work that grows with the tree:

- `validatePatched` copies the carried id index and the id set. Task 1 chose a copy over a move from one patch's
  cost: 0.05 ms at 4,903 entries, which becomes about 200 ms over 4,000 updates.
- About eight passes compare the growing list's children by identity (`applyPatch`'s path copy, the three
  passes of `validatePatched`, the reuse pass, the read analysis and the context build).

So that row's total grows with the square of the document. Plan 050 owns that cost, beside its multi-node
insert (LF-38) and the skipped repeat validation (LF-31).

## The request's reproduction (Synapta, 0.4.0 loop)

| Nodes | Whole pipeline | Patch bytes |
| ---: | ---: | ---: |
| 1,003 | 0.86 s | — |
| 4,003 | 16.0 s | 3× the document |

## This host (2026-11-29)

Bun 1.4.5; Linux 7.3.5-2-cachyos; AMD Ryzen 9 PRO 7940HS; load average 16 to 18 (a busy host; indicative).
Median of 5 runs, wall time.

| Row | Nodes | Total | Client | CPU | Updates | Sent |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| everyChange | 1,003 | 81 ms | 62 ms | 152 ms | 1,002 | 4.41× |
| perFrame | 1,003 | 21 ms | 11 ms | 48 ms | 56 | 2.27× |
| everyChange (recorded) | 4,003 | 1,018 ms | 864 ms | 879 ms | 4,002 | 4.36× |
| perFrame (gated) | 4,003 | 154 ms | 109 ms | 189 ms | 226 | 2.26× |

CPU exceeds wall at 1,003 nodes because Bun's collector runs on other threads.

Growth from 1,003 to 4,003 nodes, four times the document: the per-frame row grows 7.4 times and the
every-change row 12.5 times. Neither is linear, because each update costs work that grows with the tree.
The per-frame row sends four times the updates, each over a tree twice as large on average. Plan 050's work
above makes the per-update cost follow the patch instead.

## Two reuse misses fixed by this task

Before them, at load 7, the every-change row at 4,003 nodes took 2.9 s, 2.7 s of it on the client. A profile
split the client into `validatePatched` 0.6 s and `core.accept` 1.3 s.

- **The read analysis lost the node a child replaces below the root.** `subtreeOf` (`src/surface/core.ts`) passed
  no `previous` to its recursion, so Task 4's in-place skip fired only for the root's own children. A list nested
  under the root, as every streamed document's is, had each row looked up on every update.
- **The reuse pass built an id map for every append.** `shareNode` (`src/surface/share.ts`) built a map of the
  previous children for a child past their end. A child that moved there would already have left a mismatch at
  its old place, so with no mismatch before it the child is new and no map is needed.

Two cheaper copies were also made: `applyPatch`'s insert slices the children rather than spreading them, and
`drawnItems` copies the contexts of the in-place prefix in one `slice`. With all four changes, `core.accept`
over the stream fell from about 1.2 s to 0.27 s. `appending_to_a_nested_list_does_table_work_independent_of_its_length`
(`src/__tests__/surface-core-work.test.ts`) fails without either reuse fix.

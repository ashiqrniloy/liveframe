# Plan 046 Task 4: accepting a one-row patch at 4,900 nodes

Regenerate with:

```bash
bun --conditions liveframe:source bench/patched.bench.ts
bun bench/ab.ts af4d81d bench/streaming.bench.ts --runs 5 --threshold 1.05 --gate validationMs reuseMs validationAndReactMs
```

`bench/patched.bench.ts` builds a 4,900-node tree (a `stack` root over 4,899 `text` rows), accepts it in `createSurfaceCore()`, then chains one-row `set` patches: each is accepted with `validatePatched` against the tree the core accepted last, then by `core.accept`, which runs the reuse pass and the context build. CPU time per patch is the median of nine batches of 200, after 400 warm-ups. The gate is `patched.accept4900.cpuMs < 1`.

## Recorded runs (2026-11-29, indicative)

Linux 7.3.5-2-cachyos, AMD Ryzen 9 PRO 7940HS ×16, Bun 1.4.5. The host is never idle.

| State | Load (1 min) | CPU ms | Wall ms |
|---|---:|---:|---:|
| Task 3 head (`af4d81d`): `validatePatched`, core walks every child | 23.6 | 7.11 | 6.98 |
| Task 4, run 1 | 23.1 | 0.728 | 0.557 |
| Task 4, run 2 | 21.6 | 0.698 | 0.561 |
| Task 4, run 3 | 21.6 | 0.656 | 0.491 |
| Task 4 after the complexity split, straight after a test run | — | 0.960 | 0.768 |
| Task 4 after the complexity split, runs 1 to 4 | 11.0 to 11.4 | 0.584 to 0.687 | 0.468 to 0.586 |

Where the time went at the Task 3 head, split by hand (load 20 to 24, ms per patch): `validatePatched` 3.7, the reuse pass 2.1, the rest of `core.accept` (the context build) 2.5. A CPU profile of the final state puts most of what remains in the two copies of the record the design accepted (the carried id index and the id set, each about 4,900 entries, design M1.3) and the touched parent's child loops.

## What changed to reach it

- `validatePatched` compares a rebuilt node's children with its base pair's by position and identity. Only children out of place are looked up, walked or classified. The children member is counted from the two child counts (`frameChildren` in `src/validate/tree.ts`), and the parent's forbidden-children and count rules run again only when a child left its place or the count changed. The base side scans a rebuilt node's base children only then, and refuses a base child kept in place and claimed again elsewhere.
- `applyPatch`'s path copy slices the children array and replaces the old child by identity, in place of a `map` with a closure per child.
- The reuse pass (`src/surface/share.ts`) takes an in-place child that is the accepted tree's own object by identity, while no node has failed (`core.fail`), and copies its children array only once a child is substituted.
- The context build (`src/surface/core.ts`) is told the node each rebuilt node replaces. When that node was built under the same local-state object and drew every child, an in-place child keeps the context drawn for it. `subtreeOf` skips in-place children when none of the replaced node's children read anything.

## Streaming bench A/B (whole-tree arrival rows)

`bun bench/ab.ts af4d81d bench/streaming.bench.ts --runs 5 --threshold 1.05 --gate validationMs reuseMs validationAndReactMs`, 10 rounds (5, then one at a time while a gated row was inconclusive), load 8 to 19. For the run, `bench/streaming-client.tsx` passed `{ has: () => false }` to its separately timed `shareNodes` call, because the base's `shareNodes` does not take `undefined`. Whole-tree arrivals are fresh objects, so the identity path never applies on either side.

| Row | base | head | head/base [95%] | control/base [95%] | verdict |
|---|---:|---:|---|---|---|
| `validationMs` | 1.700 | 1.700 | 1.000 [0.944, 1.031] | 1.000 [0.838, 1.062] | pass |
| `validationAndReactMs` | 3.850 | 3.800 | 0.988 [0.902, 1.042] | 1.037 [0.878, 1.069] | pass |
| `reuseMs` | 0.400 | 0.400 | 1.000 [0.708, 1.333] | 1.000 [0.792, 1.167] | inconclusive |
| `reactWorkMs` | 2.200 | 2.150 | 0.966 [0.908, 1.050] | 1.024 [0.896, 1.059] | — |

`reuseMs` is about 0.4 ms read at the browser's 0.1 ms timer step, so its interval is mostly quantisation; its median ratio is 1.000.

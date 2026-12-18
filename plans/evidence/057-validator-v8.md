# Plan 057 Task 9: the compiled validator in V8

`validator.validateTree` on the 679-node `agent-home` tree and on the 4,994-node cap queue (`bench/fixtures/scale.ts`), profiled in Chromium (V8, through the CDP `Profiler` domain, 50 µs sampling, on the production bundle `bench/surface-cost-client.tsx` builds) and in Bun 1.4.5 (JavaScriptCore, `bun --cpu-prof --cpu-prof-interval=100`), on 2026-12-19. Host: Ryzen 9 PRO 7940HS, 16 logical CPUs, load average 19 to 54 from an unrelated campaign, so every timing below is either a paired ratio or a minimum over rounds. The profiling scripts were scratch files and are not kept. The stage `bench/surface-cost.bench.ts` gives the gated rows; `bench/ab.ts` gives the paired ratios.

## Profiles before the change (commit `f0112ec`)

Self time, as a share of attributed samples (idle and `(program)` left out). Bundle line numbers are mapped back to the source function; an `(anonymous)` frame is the closure a compiled check returns.

| Function | Chromium agent-home | Bun agent-home | Chromium cap | Bun cap |
|---|---:|---:|---:|---:|
| `enterNode` (`src/validate/tree.ts`) | 27.0% | 3.2% | 8.2% | 2.6% |
| `checkId` (`tree.ts`) | inlined into `enterNode` | 18.8% | 12.0% | 22.1% |
| `walkJson` (`structure.ts`) | 21.6% | 15.5% | 23.5% | 20.6% |
| `walkMembers` (`tree.ts`) | 11.1% | 3.1% | 11.1% | 5.8% |
| `walk` (`tree.ts`) | 10.4% | 7.8% | 9.9% | 12.4% |
| `nodeCheck`'s closure (`compile.ts`) | 9.5% | (split across `checks.ts` `closed` and `field`) | 9.5% | (split) |
| `objectCheck`'s closure (`schema.ts`) | 3.9% | 3.6% | 5.5% | 5.2% |
| `stringBytes` (`bytes.ts`) | 3.8% | 7.2% | 3.8% | — |
| The key-path regular expression | inside `enterNode` | 1.9% (its own frame) | inside `checkId` | 2.1% |

The two engines spend their time in the same functions; the shares differ mostly by what each one inlines (V8 folds `checkId` and the regular expression into `enterNode` on the agent-home tree, and JavaScriptCore splits `nodeCheck` into its `closed` and `field` calls). No function is hot in V8 and cold in JavaScriptCore, so no cause is specific to V8.

## The gap between the engines

`validateTree`'s µs per node, the minimum over 7 rounds of the stage's method (200 warm-ups, the median of five batches of 200), Chromium in wall time and Bun in process CPU time:

| Tree | Chromium | Bun | Chromium ÷ Bun |
|---|---:|---:|---:|
| agent-home, 679 nodes | 2.15 | 1.89 | 1.14× |
| Cap queue, 4,994 nodes | 1.78 | 2.09 | 0.85× |

Task 1 read 1.02–1.37× on its loaded host. V8 is at most about 1.1× slower on a small tree with many props and faster on the cap tree, so there is no V8 gap worth a change of its own.

## What the profile names: the id check

Both engines' profiles name one function that does more than its rule needs: `checkId` builds `` `${parentId}/` `` for every node (a fresh, often unflattened string), then `startsWith`, then slices the rest of the id and tests it with the key-path regular expression. As an upper bound, the walk with that test removed (the duplicate check kept) ran 20–25% faster in both engines (minimums: agent-home 2.15 → 1.63 µs in Chromium and 1.89 → 1.48 µs in Bun; cap 1.78 → 1.45 and 2.09 → 1.56).

Two shapes were tried:

| Shape | agent-home Chromium | agent-home Bun | cap Chromium | cap Bun |
|---|---:|---:|---:|---:|
| Before | 2.15 | 1.89 | 1.78 | 2.09 |
| No concatenation (`charCodeAt` for the `/`, `startsWith(parentId)`), regular expression kept on the slice | 1.98 | 1.63 | 1.66 | 1.71 |
| No concatenation, and the grammar tested in place by `isKeyPath` (no slice, no regular expression) | 1.90 | 1.57 | 1.54 | 1.62 |

(Minimums over 7 to 9 rounds, unpaired; the paired figures are below.)

The second shape was taken: `src/validate/structure.ts` replaces the `keyPath` regular expression with `isKeyPath(value, start)`, a loop over char codes with a 128-entry table of the characters a segment keeps, and both of its callers (`checkId` and `isNodeId`) use it. The grammar is unchanged; the regular expression is kept as the test oracle in `src/__tests__/fixtures/broken-ids.ts`.

## Paired A/B

Head is the in-place check; base is `f0112ec`. `bench/ab.ts` alternates base, head and a control (base again) and reports the median paired head ÷ base ratio with a 95% bootstrap interval.

The validator in both engines: a scratch copy of the stage's validator rows (one Chromium page and one Bun loop per run, both trees, the stage's method), 7 rounds, load 15 to 23:

| Row | Base | Head | Head ÷ base [95%] | Control ÷ base [95%] |
|---|---:|---:|---:|---:|
| Cap tree, Chromium wall µs/node | 2.982 | 2.676 | 0.905 [0.870, 0.919] | 1.006 [0.950, 1.070] |
| Cap tree, Bun CPU µs/node | 2.738 | 2.424 | 0.863 [0.832, 0.886] | 1.005 [0.956, 1.042] |
| agent-home, Chromium wall µs/node | 3.508 | 3.380 | 0.997 [0.908, 1.224] | 1.082 [0.966, 1.225] |
| agent-home, Bun CPU µs/node | 3.204 | 2.755 | 0.860 [0.832, 0.869] | 1.006 [0.899, 1.071] |

The cap row in Chromium meets the task's bar (at least 5% faster, the whole interval below 0.95), and Bun gains instead of losing. The agent-home row in Chromium is inconclusive: its control interval is as wide as its own, because one run times 1,200 validations of a 679-node tree in wall time on a busy host. The unpaired minimums above put it at about 12% faster.

`bench/validator.bench.ts` (Bun), `bun bench/ab.ts HEAD bench/validator.bench.ts --runs 9`, load 14 to 23. Every gated compiled-validation row:

| Row | Base | Head | Head ÷ base [95%] | Verdict |
|---|---:|---:|---:|---|
| `agent-home.compiledCpuMs` | 1.985 | 1.780 | 0.905 [0.840, 0.965] | pass |
| `core-queue.small.compiledCpuMs` (5 nodes) | 0.01395 | 0.01235 | 0.952 [0.682, 1.091] | inconclusive |
| `core-queue.medium.compiledCpuMs` | 1.222 | 1.091 | 0.838 [0.790, 0.987] | pass |
| `core-queue.large.compiledCpuMs` | 1.417 | 1.225 | 0.823 [0.728, 0.874] | pass |
| `core-queue.full.compiledCpuMs` | 1.528 | 1.323 | 0.859 [0.780, 0.941] | pass |
| `git-status.compiledCpuMs` | 0.3005 | 0.2514 | 0.876 [0.673, 0.977] | pass |
| `rack-module.compiledCpuMs` | 0.5218 | 0.4381 | 0.852 [0.652, 0.893] | pass |
| `synthetic-queue.compiledCpuMs` | 0.9254 | 0.7440 | 0.791 [0.628, 0.956] | pass |

The run's overall verdict is `inconclusive` only because of rows that never reach the id check (`applyPatch.*`, `chartPoint.*`, `validateCatalog`, `validateVocabulary`, `validateManifest`), whose intervals straddle 1 with controls just as wide. The per-feature rows that validate whole trees moved the same way (`bindings`, `keys`, `drag`, `slots`, `parents`, `icons`: 0.77–0.90×).

## Gates

- `bench/surface-cost.bench.ts` already gates `surfaceCost.validate.agentHome.chromiumUsPerNode` and `surfaceCost.validate.cap.chromiumUsPerNode` at 6 µs per node (`wall`), the provisional budget set in Task 1 from its highest reading (3.777 µs) under plan 049's rule. After this change the stage read 3.009 and 2.205 µs in Chromium (2.505 and 1.945 µs in Bun) at load 14, and every budget of the stage passed. Task 10 sets the final figure from a quiet run.
- `bench/validator.bench.ts`'s 1.5 µs per node budget in Bun is a `wall` budget. At load 14 it is missed both before and after the change (2.1–3.4 µs per node after; the base reads higher), as Task 1 found for every `wall` row on this host. The change lowers every one of those rows (the paired table above). It does not move them under the budget on a loaded host, and a quiet run is still owed (Task 10).

## Behaviour held

- `isKeyPath` is checked against the kept regular expression on 20,000 seeded ids built from every character class the grammar tells apart, from offset 0 and from offset 5 (`is_key_path_matches_the_grammar_for_a_seeded_stream_of_ids`).
- `src/__tests__/fixtures/broken-ids-baseline.json` holds the errors `validateTree` gave at `f0112ec` for 200 seeded trees with broken ids (375 errors in 159 trees; 41 trees accepted): ids outside the grammar, the parent's id without its `/`, another parent's prefix, duplicates, wrong root ids and bad `focus` values. `validator_errors_match_the_parent_commit_for_a_seeded_stream_of_broken_trees` compares kind, pointer, node and text, in order. The capture script ran the fixture's generator in a worktree at `f0112ec` and was not kept, so re-capturing means running the same generator against that commit.
- Mutations: accepting lowercase hex fails the grammar test; letting an empty segment through fails it and three existing rows (`structure_pieces_match_tree_walk`, `each_row_fails_as_specified`, `expected_text_is_actionable`); dropping the check that the parent's id is followed by `/` fails only the new seeded-tree test.
- `corpus_trees_get_one_verdict_from_all_three`, the corpus replay, `structure_pieces_match_tree_walk` and the patch differential and fuzz tests pass unchanged.

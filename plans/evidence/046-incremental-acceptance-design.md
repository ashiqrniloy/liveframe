# 046 Incremental acceptance design: the acceptance record, `validatePatched`, the pull stream and single-draw hydration

Design for plan 046 Task 1 (`0.5.0`). **Approved 2026-11-29:** [`decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md`](../../decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md); the owner chose every proposal below. It covers LF-35, the 0.5.0 half of LF-36 and LF-39 from [`requests/synapta-0.4.0-requests.md`](../requests/synapta-0.4.0-requests.md). It changes three spec statements: §9.1 "There is no renderer patch prop or incremental validation" (`docs/spec.md:1434`), the §7.2 `streamElements` contract (`docs/spec.md:792-800`) and the §11 second hydration draw (`docs/spec.md:1631`). It also extends §10 (`:1465`, the three implementations; `:1473`, immutable inputs). The plan cites older line numbers (`:1370`, `:784-792`, `:1550`); plan 045 moved them, and the wording is unchanged.

Rules are numbered per item so Tasks 2 to 9 can cite them: `A.*` the acceptance record, `V.*` `validatePatched`, `S.*` the pull stream and its patch, `H.*` hydration, `B.*` the byte bound. The release scope is [`decision-logs/2026-11-24-2209-release-0-5-0-scope.md`](../../decision-logs/2026-11-24-2209-release-0-5-0-scope.md). Its break table already allows "the `ElementStream.push()` result, the `implement()` portal declaration" for plan 046 (row "Renderer"). This note chooses their exact shape. No stored document changes.

Code read for this design: `src/validate/tree.ts:36-485` (the walk, its context, `enterNode`, `checkId`, `walkItems`, `checkReferences`, `checkFocus`), `src/validate/compile.ts:110-140` (the facts table), `src/validate/offered.ts:14-56` (`validated`, `markValidated`, `checkOffered`), `src/host/served.ts:60-75` (`reviveServed` marks a revived tree), `src/validate/patch.ts:1-60` (`indexTree`, the per-apply index copy), `src/validate/bindings.ts:47-84` (`isGated`, the 10,000 expression-node bound), `src/surface/core.ts:897-1100` (`branch`, `build`, `check`, `stage`), `src/surface/share.ts`, `src/sdk/stream.ts:22-30` and `:542-717` (`ElementStream`, `Stream.push`, `snapshot`), `src/react/implement.ts`, `src/react/renderer.tsx:95-130`, `:215-256` and `:330-410` (the item cache, `hydrating`, `portal`), `bench/stream-loop.bench.ts`, `src/__tests__/fixtures/stream-loop.ts` and `plans/evidence/042-stream-loop-baseline.md`.

React 19 documentation (`/reactjs/react.dev`, read 2026-11-29 with `ctx7`):

- `useSyncExternalStore`'s `getServerSnapshot` "runs on the server when generating the HTML" and "on the client during hydration". After hydration React reads `getSnapshot`. `<Surface>`'s `hydrating` flag (`src/react/renderer.tsx:352`) is true for the hydrating render only.
- "React automatically re-renders all the children that use a particular context starting from the provider that receives a different value … Skipping re-renders with `memo` does not prevent the children receiving fresh context values." Rule H.4 relies on this: a context read by declared nodes reaches them through the cached, identical elements of their ancestors, and nothing else re-renders.

---

## Summary of rulings

| # | Item | Proposal | Owner's choice |
|---|---|---|---|
| **1** | Acceptance record (LF-35) | **One module-private `WeakMap` keyed by tree object and then by the validator's facts entry, holding the walk's totals.** It is written only by the compiled walk on `ok` and by `validatePatched`. | **Approved** (the record as proposed). |
| **2** | `validatePatched`: move or copy the record (LF-35) | **Copy** (changed from the plan's "move", on measurement M1.3). Copying the 4,903-entry index costs 0.05 ms. The base stays known, so patching it twice stays incremental. | **Approved: the copy.** |
| **3** | Pull form (LF-36) | **The break:** `push(chunk): Result<{ readonly changed: boolean }>`, plus `take()`. The object leaves room for plan 054's `errors`. | **Approved: `Result<{ changed }>`.** |
| **4** | Portal declaration (LF-39) | **The break:** `implement(definition, Component, { portal: true })`. Only declared implementations receive `portal`. | **Approved: declare portal.** |
| **5** | Byte bound (LF-36) | **Not reachable with the four existing operations (M2).** Proposal: gate 046 at the measured ratio on 1,024-character frames and move the 1.5× target to plan 050 with a multi-node insert (LF-38). | **Approved: 2.5× now, 1.5× in plan 050.** |

---

## Measurements (made before anything is built)

Host: Bun 1.4.5, Linux 7.3.5-2-cachyos, AMD Ryzen 9 PRO 7940HS, load average 10 to 14 throughout (not a quiet host). The figures are indicative. Throwaway scripts in the session scratchpad produced them, and they are not committed (plan rule). Each method below is exact enough to repeat, and Tasks 4 and 7 replace them with committed benches.

### M1 — Accepting a one-row patch at 4,903 nodes

Method: `renderElements(streamLoopDocument(4900))` gives a 4,903-node tree, the request's size: a stack holding a title and a stack of 4,900 text rows. Each of 200 revisions applies one `set` that changes one row's `text` (`applyPatch`), then `createSurfaceCore({ catalog, validator }).accept` on a core already holding the previous tree. Medians in ms, two runs each.

| Step | Run 1 | Run 2 | Notes |
|---|---:|---:|---|
| `applyPatch` | 1.05 | 1.01 | Almost all of it is `indexTree` rebuilding the index of the previous tree, because each patched tree is a new object (`src/validate/patch.ts:8-24`). |
| `validateTree` (whole walk) | 5.65 | 5.42 | 1.10 to 1.15 µs per node; the request's audit figure was 1.3 to 1.6. |
| Reuse pass (`shareNodes`) | 0.93 | 0.92 | It compares every row with `sameJson`, so it is linear in the tree. |
| Context build | 1.56 | 1.64 | Computed as accept minus validate minus reuse. |
| **Apply + accept** | **9.32** | **9.38** | The request reports 7.9, of which 6.6 is validation. |

A second method replaced `validateTree` on the validator object with an identity function (the facts entry is keyed by the object, so the core still reads its facts), which isolates the core's own work. Validation skipped, accept took 1.89 and 2.07 ms: reuse 0.75 to 0.77 ms and build 1.12 to 1.33 ms.

- **M1.1 Validation is 60 % of the cost and is the only part LF-35 names.** Removing it alone leaves about 3 ms (apply 1.0, reuse 0.8, build 1.2). The 1 ms gate needs Task 3's carried index and Task 4's identity early returns too, as the plan already says.
- **M1.2 The floor is the sibling loop of the touched parent.** All 4,900 rows sit under one parent, so the touched parent's children are walked once per patch in apply, reuse and build. Measured alone on 4,900 children: 0.05 to 0.08 ms for a `WeakMap` lookup per child, 0.012 to 0.018 ms for an identity compare and 0.007 ms for an array slice. Today's build spends about 250 ns per cached child (`build`'s `entries.get` plus `before.seen.every(...)`, `src/surface/core.ts:985-992`). Task 4's early return must reduce an unchanged child to an identity compare, in `branch` as well as in `shareNode`. Otherwise the context build alone uses the budget.
- **M1.3 Copying the record is cheap.** `new Map(index)` of a 4,903-entry index, plus an empty `gated` set, takes 0.049 ms median. The 1.0 ms `applyPatch` cost is the index **build**, not the copy. Ruling 2 rests on this figure.

### M2 — Patch bytes of the 4,003-node stream with one `take()` per frame

Method: `streamLoopDocument(4000)` (229,954 characters) in 4-character chunks through today's `streamElements`. `take()` does not exist yet, so a frame keeps the latest tree `push()` returned and sends `{ patch: diffTrees(lastTaken, latest) }`, or `{ tree }` for the first frame. Task 6's stream patch must round-trip like `diffTrees`' (`stream_patch_matches_diff_trees_in_effect`), so its operations are the same in effect and its bytes about the same. The final tree after `end()` goes as a patch (rule S.7). "Sent" is the summed JSON text of every message over the document's length.

| Frame (characters per `take()`) | Messages | Operations | Sent | Inserted nodes | Framing (envelope + operation fields) |
|---|---:|---:|---:|---:|---:|
| every change | 4,003 | 4,000 | 4.28× | 1.14× | 3.14× |
| 128 (the plan's per-frame row) | 1,797 | 4,000 | **3.10×** | 1.14× | 1.96× |
| 1,024 | 225 | 3,984 | 2.26× | 1.13× | 1.13× |
| 4,096 | 57 | 3,927 | 2.16× | 1.12× | 1.04× |
| 1,003 nodes, 128 | 438 | 1,000 | 3.11× | 1.14× | 1.96× |

What these figures mean for the 1.5× bound (finding B, ruling 5):

- **B.1 The inserted nodes alone are 1.14× the document.** A tree node carries its key-path id (`"id":"root/rows/r41"`), which the element only implies through its `key`.
- **B.2 Each `insert` adds about 50 characters of operation fields** (`{"op":"insert","parent":"root/rows","index":41,"node":…}`), about 0.9× of a row this small. Each message adds about 110 characters of envelope (`format`, `catalogId`, `surfaceId`, `base`, `revision`).
- **B.3 No frame size reaches 1.5× with single-node inserts:** the ratio tends to about 2.05× (1.14 + 0.9). This is the case the plan's handoff names ("fails on framing alone").
- **B.4 Compression does not rescue it.** The gzipped messages of one response, over the gzipped document, are 2.52× at 128 characters, 1.81× at 1,024 and 1.69× at 4,096, because the document compresses as well as the patches do.
- **B.5 A multi-node insert would.** Estimated by merging consecutive inserts under one parent into one `{ op: "insert", parent, index, nodes: [...] }`: 2.58× at 128 characters (the envelope dominates small frames), **1.33× at 1,024**, 1.20× at 4,096 and 1.17× at 16,384. That is a patch-format change: plan 050's LF-38.
- **B.6 The 128-character frame is envelope-bound under any format.** Its 1,797 envelopes are 0.86× of the document by themselves.

---

## A — The acceptance record (LF-35; Task 2)

- **A.1 What is stored.** For each accepted tree object, and each validator that accepted it, a frozen `Accepted`: `nodes`, `bytes`, `depth` (deepest level reached), `expressions` (the expression-node count), the id index, the `gated` id set, the `refProps` references and the `focus` mark. These are exactly what the walk's `TreeContext` already holds at the end of a successful walk (`src/validate/tree.ts:36-60`), plus `depth`, which the walk checks per node but does not keep.
- **A.2 Keys.** `WeakMap<UiTree, WeakMap<ValidatorFacts, Accepted>>`. The inner key is the validator's entry in the facts table (`src/validate/compile.ts:123`), and the compiled walk captures it when `compileValidator` builds it. A reader looks it up with `factsOf(validator)`.
- **A.3 Writers.** Two only:
  1. the compiled whole-tree walk, just before it returns `ok` (`src/validate/tree.ts:113`);
  2. `validatePatched` on its incremental success (V.6).

  `markValidated` (`src/validate/offered.ts:24`) and its one caller, `reviveServed` (`src/host/served.ts:73`), are removed. That caller has just run the walk, which now writes the record itself. No export writes the record and no public type shows it.
- **A.4 What reads as unknown**, and so is walked whole, as today:
  - **A JSON copy** (`JSON.parse(JSON.stringify(t))`, `structuredClone`, a framework's copy): a new object, so the map has no entry.
  - **A tree from another realm:** its object was never a key in this copy's map. The walk then rejects its prototype with the realm diagnostic, as today.
  - **A wrapped validator** (`{ ...validator }`): it is not in the facts table, so `factsOf` returns `undefined` and the core still fails closed with `catalog-mismatch` at `/validator` (plan 033 D5). If such a wrapper calls the original compiled walk, that walk records under the original's facts entry, which is true: that walk accepted the tree. A reader holding only the wrapper still finds no record.
  - **A validator from another library copy:** its facts live in that copy's table and its walk writes to that copy's map. Neither is reachable from this copy.
  - **A replaced `validateTree`** (`bench/streaming-client.tsx:98-99` assigns over it): a replacement that does not run the compiled walk writes nothing. That is why the record is written inside the compiled closure, not by the caller of `validateTree`.
- **A.5 Who reads it, and how limits apply.**
  - **The surface core's `check`** (`src/surface/core.ts:1029`) skips the walk only when `acceptedBy(input, validator)` exists **and** `nodes`, `bytes` and `depth` are within the limits it would pass (`DEFAULT_LIMITS` merged with `options.limits`, the same merge as `createContext`). Otherwise it walks, so a known tree over the core's limits gets exactly the walk's error. The expression bound is fixed (10,000, `MAX_TREE_EXPRESSION_NODES`) and already held at write time.
  - **`checkOffered`** reads the record as plain membership, ignoring the totals, exactly as `validated` is read today. Its results do not change (Task 2 test `check_offered_results_are_unchanged`). Comparing totals there would newly reject a tree a host accepted under larger limits.
  - **`applyPatch`** reads the record's index when the base is known (Task 2) and keeps `indexTree` for an unknown base. The index's entries change from `{ node, parent: Entry }` to `{ node, parentId }`, so carrying it (V.6) replaces only the touched path's entries, not every child of a copied parent.
- **A.6 Mutation.** The record describes an object. Spec §9.1 (`:1428`) and §10 (`:1473`) already require trees in use to stay immutable. §10 gains one sentence: changing an accepted tree afterwards is a caller error, and the library may keep treating it as accepted. That is true today for `core.accept` (it keeps the accepted tree) and `checkOffered` (`validated`). Freezing is rejected (see "Options considered").
- **A.7 Fail closed.** Every doubt is "unknown": no record, a record for another validator, totals over the limits, or a base the incremental path does not model. Unknown means the whole walk runs. The record can never make a walk reject what it would accept, or accept what it would reject. It can only skip a walk whose answer it already holds.
- **A.8 Law 2, the exact condition under which a walk is skipped:** the very object was returned `ok` by this library copy's compiled walk, or by `validatePatched` (V.6), for a validator with this facts entry, and its recorded `nodes`, `bytes` and `depth` are within the caller's limits.

## V — `validatePatched` (LF-35; Tasks 3 and 4)

- **V.1 Signature.** A root export beside `applyPatch`:
  ```ts
  validatePatched(base: UiTree, patch: unknown, validator: CompiledValidator, options?: ValidateTreeOptions): Result<UiTree>;
  ```
- **V.2 Contract.** For every input, the result equals `applyPatch(base, patch)` and then `validator.validateTree(result, options)`: the same `ok`, a deep-equal tree, and the same errors in the same order with the same pointers. A failure of `applyPatch` is returned as is.
- **V.3 Incremental path.** It runs only when the base is known (A.8, with `options.limits`). After applying the operations, it runs the walk's own functions (`enterNode`, `walk`, `checkReferences`, `checkFocus`) with a context seeded from the record, on the touched nodes only:
  - `set` checks the node's own fields, its place under its parent, and its children's places when its kind changed;
  - `insert` walks the inserted subtree at its depth, checks its ids against the index and checks the parent's child rules;
  - `remove` takes the subtree's ids, references, `gated` ids and totals out, and checks the parent's child rules;
  - `move` checks the parent's child rules.

  A subtree's totals come from running the same walk on it with a scratch context. Inserted subtrees are walked anyway. Removed ones are walked only to count them, in time proportional to the subtree. The child-count tally runs only when the parent's kind has count rules (`structure.children.get(kind) instanceof Map`, `src/validate/tree.ts:410`). A `stack`, with `children: "any"`, costs nothing per sibling.
- **V.4 Budgets are updated, not recounted.** `nodes`, `bytes` and `expressions` change by each operation's exact difference. `depth` is kept as an upper bound: an insert can raise it, and a remove leaves it unchanged. An upper bound over the limit sends the call to the whole walk, which gives the exact answer, so an over-estimate costs time and never changes a result. Ids use the index. References and the focus mark are re-checked once, after the last operation, against the index and `gated`, over the references only.
- **V.5 Fallback.** An unknown base, any failed check on the incremental path, or any state it does not model (for example a `set` that adds or removes a `when` above a reference target, if the implementation keeps that case simple) returns exactly what `applyPatch` followed by `validateTree` returns. **The incremental path decides only "accepted". Every error comes from the whole walk** (`lean-build`: it never produces an error of its own).
- **V.6 The record is copied** (ruling 2; the plan proposed a move). On success, the result gets a new `Accepted`: the base's index, `gated` set and references copied and edited, and the totals updated. The base keeps its own record. Patching the same base twice is incremental both times. The copy is linear but cheap (M1.3: 0.05 ms at 4,903 nodes, about 10 ns a node against the walk's 1.1 µs). The rest of the work is proportional to the touched nodes plus the sibling count of each touched parent.
  - *Not chosen, move:* the base's record is deleted and its maps are edited in place. The call is then strictly proportional to the patch, and a second patch of the same base is walked whole. Task 3's test `second_patch_on_the_same_base_is_walked_whole` stays.
- **V.7 Where it is called.** By the client: plan 045's `createTransport` `patched` step (`src/surface/transport.ts`), the demo host's tests and `bench/streaming-client.tsx --patches`. The core then skips the walk through A.5. No `patch` prop on `<Surface>` (`decision-logs/2026-10-30-1928-tree-patch-format.md`: the app owns transport).
- **V.8 Rule 2 (no fourth implementation).** Spec §10 still names three implementations. The incremental path is the arrival walk's own functions on a subset of nodes, and the differential tests (`validate_patched_equals_apply_then_validate_over_the_corpus`, the fuzzed stream) prove it equal to the walk. `docs/conformance.md` says a port may omit it, and a port that has it must give the whole walk's results.

## S — The pull stream and its patch (LF-36; Tasks 5 to 7)

- **S.1 Shape** (ruling 3):
  ```ts
  type ElementStream = {
    /** Reads a chunk. `changed` is true when the nodes that can be drawn changed since the last `take()`. Builds no tree. */
    push(chunk: string): Result<{ readonly changed: boolean }>;
    /** The tree of the nodes completed so far and the patch from the last taken tree, or undefined when nothing changed. */
    take(): { readonly tree: UiTree; readonly patch?: TreePatch } | undefined;
    /** What `renderElements` returns for the whole text, as today. */
    end(): Result<UiTree>;
  };
  ```
  The object result is the default the plan's handoff asked for. Plan 054 (LF-58) can then add `errors` to it as a widening, where a bare `boolean` would need a second break in 0.6.0.
- **S.2 `push`** feeds the reader and returns `{ ok: true, value: { changed } }`. A malformed document or a reached limit returns the failure, and the same failure from then on, as today. It builds no tree (`snapshot` moves behind `take()` unchanged in what it builds).
- **S.3 `take`** returns `undefined` when nothing changed since the last take, when nothing can be drawn yet, or after a failure. Otherwise it returns a tree numbered one above the last taken tree; the first is `revision + 1`.
- **S.4 `end`** is unchanged. After a successful `end()`, one more `take()` returns the final tree when it differs from the last taken one, with its patch.
- **S.5 Taken trees are not recorded** (a design finding; Task 5 is amended). The plan's Task 5 says "Task 2's record knows" every taken tree, but Task 2 says only the walk and `validatePatched` write the record. The stream build is the third implementation of the tree rules. The parity test holds it to the walk case by case, but it is not the walk. Recording its trees would add a third writer and let a build bug skip the arrival walk. Nothing needs it either: the client receives JSON, which is unknown by A.4, validates the first tree whole and then uses `validatePatched`. A host that serves taken trees pays one walk at its first `checkOffered`, as today.
- **S.6 The stream's patch** (Task 6) compares the open path of the last taken tree with the new one, using node identity for everything to its left. It emits only `insert`, `set` and `remove` (`move` never occurs in an append). Where the shape is not an append (a member after `children`, a `$ref` resolved at the end, an invalid node dropped), it falls back to one `diffTrees(lastTaken, tree)`, and to no `patch` when that fails. Its work per take is proportional to the nodes added since the last take plus the depth of the open path.
- **S.7** After the first take, a clean stream sends only patches, the final frame included. That removes the whole final tree that made plan 042's coalescing loop 2.47×.
- **S.8 Law 2.** Every taken tree passes the checks `renderElements` makes (unchanged). A stream patch is data: the client checks it with `validatePatched` against a base its own validator accepted (Task 6 test `tampered_stream_patch_is_rejected_by_validate_patched`).

## H — Single-draw hydration (LF-39; Task 8)

- **H.1 Declaration** (ruling 4):
  ```ts
  implement(definition, Component);                       // Component's props have no `portal`
  implement(definition, Component, { portal: true });     // Component's props carry `portal: HTMLElement | undefined`
  ```
  Two overloads. `ImplementationProps` loses `portal`. `PortalProps = ImplementationProps & { readonly portal: HTMLElement | undefined }` is the props type of a declared implementation. `Item` (a child's props in `items`) loses `portal` too. The binding records `portal: boolean`.
- **H.2 Hydration.** During the hydrating render every implementation is called once, with `portal` undefined for declared ones, which is what the server drew. After mount only declared nodes render again, with `portal` set. The 679-node agent-home tree goes from 1,358 implementation renders to 679 plus one per declared node.
- **H.3 Client mount without hydration** is unchanged: the wrapper and portal commit first, then each implementation draws once, declared ones with `portal` set (`src/react/renderer.tsx:350-361`).
- **H.4 Mechanism.** The item cache is no longer keyed on `portal`, so the `useMemo` keyed on `[core, portal, diagnosed]` at `src/react/renderer.tsx:388` drops `portal`, and the `root` memo drops it from its dependencies. A declared node renders through an internal wrapper that reads `portal` from a module-private context the `<Surface>` provides, and passes it as the prop. Per React's documentation, a context change reaches its readers through memoized, identical ancestor elements, and nothing else re-renders. No implementation reads the context itself, so the plan's "no new context an implementation must use" holds.
- **H.5 Hazard for Task 8.** `drawTree = hydrating || portal !== null` (`:368`). With the portal no longer redrawing the tree, a render after hydration (where `hydrating` is false) that runs before the portal ref is set must still draw the tree. A surface that hydrated keeps drawing it, and the test `hydration_draws_each_implementation_once` covers the order.
- **H.6 `/dom`** is unchanged (no hydration, `docs/spec.md` §11 `/dom`). Its `node.portal` stays.
- **H.7 Laws.** None changes. Only app implementations run (law 1). The renderer validates before drawing on the server and the client (law 2). The hydration tests assert that `onRecoverableError` is never called.

## B — The byte bound (LF-36; Task 7)

Finding (M2): with the four existing operations, the summed patch bytes of the 4,003-node stream cannot reach 1.5× the document at any frame size. Single-node inserts tend to about 2.05×. The plan's 128-character per-frame row measures 3.10×, and its envelopes alone are 0.86×.

Proposal (ruling 5):

- **B.7** Task 7's per-frame row takes one tree per **1,024** characters. That is about one 16 ms frame of a source that delivers 64 KB/s, a buffered or replayed model stream. Its gate is **sent bytes under 2.5× the document**, against 2.26× measured, with the first frame whole and the final frame a patch. The time gates (500 ms on both rows) are unchanged.
- **B.8** The 1.5× target moves to plan 050 with LF-38's multi-node insert, estimated at 1.33× at 1,024 characters (B.5). Plan 050 adds the operation and tightens Task 7's gate to 1.5×.
- **B.9** The every-change row is gated on time only. Its byte ratio (4.28×) is recorded, not gated.

## Spec text that replaces today's

Applied by the tasks that build each change, not by this one.

- **§9.1** (`:1434`, Task 3). Replace "There is no renderer patch prop or incremental validation." with:

  > There is no renderer patch prop. `validatePatched(base, patch, validator, options?)` returns what `applyPatch` followed by `validator.validateTree(result, options)` returns, errors included. When this library copy's validator accepted `base` (§10) and the result fits `options.limits`, it checks only the nodes the patch touches and updates the whole-tree budgets by difference, and the result is known to that validator as well. Otherwise it validates the whole result.

- **§7.2** (`:792-800`, Tasks 5 and 6). Replace "After each chunk it returns a new `Result<UiTree>` when the set of **completed** nodes changed, else `undefined`." and the "Every tree is a valid tree … `diffTrees(previous, next)` patches" sentence with:

  > `push(chunk)` reads the chunk and returns `{ changed }`: true when the nodes that can be drawn changed since the last `take()`. It builds no tree. `take()` returns `{ tree, patch? }`, the tree of the nodes completed so far and the `liveframe/tree-patch/1` patch from the last taken tree (none for the first), or `undefined` when nothing changed. Every taken tree is a valid tree (law 2), numbered `revision + 1`, `revision + 2`, … in take order. After `end()`, one more `take()` returns the final tree when it differs from the last taken one. A malformed document or a reached limit makes `push` return that failure from then on.

- **§11** (`:1631`, Task 8). Replace "and the tree is drawn a second time after mount with `portal` set" with:

  > and each implementation draws once while hydrating. After mount, only implementations declared with `implement(definition, Component, { portal: true })` draw again, with `portal` set; no other implementation receives `portal`.

- **§10** (`:1465`, `:1473`, Tasks 2 and 3), added:

  > The arrival walk records each tree it accepts, by object identity and by validator, with its totals. A tree so recorded is not walked again by that validator while its totals fit the limits in use (`createSurfaceCore`, `<Surface>`, `/dom` `mount`, `checkOffered`). A copy, a tree from another realm and any validator this copy did not compile are unknown. Changing an accepted tree afterwards is a caller error. `validatePatched`'s incremental path runs the walk's own node checks on the touched nodes and is proved equal to the walk. It is not a fourth implementation.

## Declaration changes (for `register-0.5.0.json`)

| Subpath | Declaration | Kind | Task | Migration heading |
|---|---|---|---|---|
| `.` | `validatePatched` | `added` | 3 | — (CHANGELOG, adopters row) |
| `./sdk` | `ElementStream` (`push` result, `take`) | `changed` | 5 (and 6 if it lands together; otherwise `widened` for `patch`) | "streamElements: push reports a change, take builds the tree" |
| `./react` | `ImplementationProps` (no `portal`), `implement` (third argument), `PortalProps` | `changed` / `added` | 8 | "implement: declare portal use" |

`register-0.5.0-starter.json`: the starter's overlay implementations change their call, but its exported declarations do not. The API gate decides.

## Options considered and rejected

- **A flag on the tree** (a symbol or hidden property): data can carry a property, and `structuredClone` or a framework may copy it. A module-private `WeakMap` cannot be forged from data (Task 2's own analysis).
- **A boolean record** (today's `validated`): a tree accepted under large limits would then pass a core with small ones. Totals make any later limit a constant-time check.
- **Freeze accepted trees:** a deep freeze is a second walk, and §9.1 says application neither mutates nor freezes caller objects.
- **Move the record** (the plan's proposal): strictly proportional to the patch, but the base becomes unknown, so a retried or second patch of one base is walked whole and the record's maps are mutated in place. M1.3 shows the copy costs 0.05 ms at 4,903 nodes, so the simpler contract wins. The owner may still choose move (V.6).
- **Errors from the incremental path:** pointers and order would have to match a document-order walk, a second implementation of the error rules (rule 2).
- **Record taken stream trees** (Task 5 as drafted): it adds a third writer and trusts the stream build in place of the walk; see S.5.
- **`push(): Result<boolean>`** (the plan's first sketch): plan 054 would need a second break to add `errors`.
- **Keep `push()` and add `take()` beside it** (additive): two ways to read one stream, and the default stays the one that invites a diff per node.
- **Portal by getter tracking:** the adapter spreads the item into props (`src/react/renderer.tsx:114`), which reads every property.
- **Keep `portal` on every implementation and redraw declared ones only:** an undeclared implementation would read a stale `undefined` with no error. Removing the prop from its type makes that mistake a compile error.
- **Keep two hydration draws (decline LF-39):** valid, but 1,358 against 679 renders (44.5 ms against 15.8 ms, development build, `plans/evidence/040-bench-attempt-best.md:147-148`) stays the cost of every server-rendered surface.
- **Gate gzipped bytes:** the document compresses as well as the patches do (B.4), so the ratio barely moves.
- **Keep the 128-character frame and 1.5×:** the gate would fail by design (B.6).

## Amendments to later tasks (applied to the plan 2026-11-29)

- **Task 2:** `reviveServed`'s `markValidated` call is removed with the function (A.3). `checkOffered` reads membership only (A.5). The index entries carry `parentId` (A.5).
- **Task 3:** per V.6, the record is copied. "The record moves" and its test become "the base stays known" (`second_patch_on_the_same_base_is_also_incremental`). The Expected Outcome's "in proportion to the patch" gains "plus one copy of the base's id index".
- **Task 4:** the identity early return covers `branch`'s child loop as well as `shareNode` (M1.2).
- **Task 5:** `push` returns `Result<{ changed }>` (S.1). The criterion "Task 2's record knows it" is removed (S.5).
- **Task 7:** the per-frame row is one take per 1,024 characters, gated under 2.5×. The 1.5× bound moves to plan 050 (B.7 to B.9).
- **Plan 050:** gains the multi-node insert and Task 7's tightened 1.5× gate (B.8).

## As shipped

Added by Task 10a (2026-11-30). Where Tasks 2 to 9 shipped something other than the rules above, the task notes in the plan are the record; this list points to them.

- **A.1, the record's contents (Task 2).** The record holds the walk's own id `Set`, not a `{ node, parentId }` index: building index entries in the walk cost 4 to 5% on three walk rows (`bench/ab.ts`, 1.04 to 1.05). The node index stays `src/validate/patch.ts`'s per-tree cache (`indexTree`). `validatePatched` carries it to an accepted result with `keepIndex`, so a chain of patches still builds it once. `acceptedBy` takes the facts entry, not the validator, so `accepted.ts` imports nothing.
- **A.5, limits (Task 2).** `acceptedWithin` in `src/validate/tree.ts` compares the totals with the merged limits and treats a limit that is not a positive safe integer as unknown, so the walk reports it.
- **V.3, what is walked (Task 3).** A one-row `set` walks two nodes, the old row (to count its bytes and expression nodes out) and the new one. The test counts walks with a `Proxy` on `props`, because the compiled node check is a closure no spy reaches.
- **V, sibling passes (Task 4).** A rebuilt node's children are compared with its base pair's by position and identity, and only the ones out of place are looked up. The children framing comes from the two counts (`frameChildren`), and the child rules re-run only when a child left its place or the count changed. `validatePatched` alone measured 1.08 ms before this; with it, apply, accept and context build together take 0.6 to 0.7 ms.
- **Transport (Task 4).** `createTransport` takes `validator` and optional `limits`, the surface's own, because the record is per validator object. A patch whose tree is invalid is now `patch-failed` and asks for the whole tree, where it used to be drawn as the fallback.
- **S.2, taken trees within the bounds (Task 5, fixed after it).** A take counts its open shells' bytes and expression nodes, the closing bracket and the revision's digits, and returns `undefined` rather than a tree past `limits.bytes` or the expression bound. This bug predates the plan (plan 028) and was fixed at the owner's request.
- **S.6, the stream's patch (Task 6).** In a stream a `set` appears only after a dropped key is reused. `move` is never emitted.
- **B.7, the gates (Task 7).** Only the per-frame row is gated (500 ms, 2.5 times). The every-change row is recorded at about 1.0 s, and plan 050 Task 9 owns its cost. Both rows grow faster than linearly, because each update copies the carried id index and the id set.
- **H.5 (Task 8).** The `useState(hydrating)` guard is kept, but no test can reach it, since React batches every update of the hydration commit with the portal ref's `setPortal`. `conformancePage()` and `rendererSuite()` rebuild bindings and now keep the declaration. An adopter wrapper that rebuilds bindings must do the same.
- **Streaming suite (Task 9).** The suite streams with `renderToReadableStream`, not `renderToPipeableStream`, because `/conformance/react` may import only React and relative modules (`portability.test.ts`). The pipeable form is proved in the repository tests. Keep an arriving tree's state inside the surface's own Suspense boundary: state held above a pending sibling boundary makes React client-render that sibling.

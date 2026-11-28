# 045 Host session design: the served record, the session, the store additions and the client transport

Design for plan 045 Task 1 (`0.5.0`). It covers LF-28, LF-30, LF-33 and LF-62 from [`requests/synapta-0.4.0-requests.md`](../requests/synapta-0.4.0-requests.md), plus the backlog entries "Do not carry a prior render's `patch`, `reset` or `migrated` on a skipped `renderPlacement`" and "Carry the manifest on `Served` or document the lookup". It extends `docs/spec.md` §7.4, §7.7, §10, §11 and §13, and restates §7.7 Rule 1 and §14. Rules are numbered per item (`D.*` the result of a render, `P.*` the served record and revive, `T.*` `ServedStore`, `N.*` the session, `L.*` loading, `G.*` a page, `K.*` tenancy, `Y.*` listing and deletion, `F.*` the frame and the transport), so Tasks 2–10 can cite them. The release scope is [`decision-logs/2026-11-24-2209-release-0-5-0-scope.md`](../../decision-logs/2026-11-24-2209-release-0-5-0-scope.md); its break group "host contracts: the intent origin, the `Served` shape, the `Store` interface (including a paged `listPlacements`)" and its one new stored format, `liveframe-served/1`, bound what this plan may change.

Code read for this design: `src/host/types.ts:23-120`, `src/host/render.ts:1-60` and `:140-400`, `src/host/intent.ts:1-200`, `src/store/index.ts`, `src/store/load.ts:40-200`, `src/store/verified.ts`, `src/validate/offered.ts:15-50`, `src/validate/patch.ts:36-47`, `src/surface/core.ts:120-210`, `examples/demo-host/server.ts:200-420`, `examples/demo-host/client.tsx`, spec §7.4 (`docs/spec.md:887-956`), §7.7 (`:1161-1210`), §14 (`:1903-1918`), `docs/host.md:120-150` and `:248-275`, and `decision-logs/2026-11-08-1115-stateless-host-pipeline.md`.

---

## The boundary with spec §14

Every addition is an **interface** (`ServedStore`, the optional `Store` methods), a **reference implementation** for tests and single-node hosts (`memoryServedStore()`, the two reference stores), a **pure function** (`toServedRecord`, `reviveServed`, `renderPlacements`, the transport's reducer) or a **composition of those** that holds only its arguments (`createSession`). The library still ships no storage backend, no transport protocol or wire encoding, no viewer session or identity, no tenancy policy and no authorisation. `authorize`, `dispatch`, `resolve` and `admit` stay the host's, and the order `checkOffered`, confirmation, claim, `authorize`, effect is unchanged (law 4, §7.7 Rule 5).

## Summary of rulings

| # | Finding | Ruling | Reason |
|---|---|---|---|
| **1** | Statelessness (§7.7 Rule 1; the 2026-11-08 decision) | **The session serialises through `ServedStore.put`'s compare-and-set and holds only its two arguments.** No queue, lock, map, cache or timer. Rule 1 stands and gains one sentence naming `ServedStore` as where the state lives. | An in-process queue is the state Rule 1 forbids, and it serialises nothing across replicas, which is the case LF-28 exists for. A compare-and-set on the stored record serialises every replica at the one place they share. |
| **2** | Which manifest a revived validator is compiled from | **The record carries `package: { id, version, hash }` only.** `reviveServed` reads the package through `wiring.store` and `wiring.verified`, requires `hash`, and compiles from that verified manifest. `Served.manifest` is that frozen manifest, by reference. | A manifest read from a record would let a tampered record widen what `checkOffered` accepts (law 2). The verified package is already in hand at R2, so carrying its manifest costs one reference and closes the backlog item. |
| **3** | Aliases across placements in one `resolve` | **Each `SourceCall` gains `id` and `placementId`; the answer is keyed by `id`.** For `renderPlacement`, `id === alias`, so every existing resolver works unchanged. For `renderPlacements`, `id` is `JSON.stringify([index, alias])`, built by the library and opaque to the host. | Additive: no host's `resolve` breaks. JSON-encoding a pair cannot collide (unlike a `placementId/alias` separator), and keying by request index stays unique when a page holds one placement twice. A resolver that keys a page's answer by `alias` gets `failed` for every call: it fails closed. |
| **4** | Paging changes `listPlacements`'s return type | **The break:** `listPlacements(query?)` resolves a page. | Already approved in the 0.5.0 scope (break group "the `Store` interface (including a paged `listPlacements`)"). Graft shows no caller in `src/host` or the demo host. A second optional method would leave the unpaged listing the default on a store with a million placements. |
| **5** | `deletePackage` and immutability | **Proposed: a delete keeps a tombstone `{ id, version, hash }`.** A later `putPackage` of a different hash under that `(id, version)` still rejects with `version-conflict`; the same hash restores the package. Tombstones are not listed. | It keeps §7.4's rule "a second hash under an existing `(id, version)` is refused" true after a delete, so an unpinned placement and a stored `ServedRecord` (rule P.4) stay protected without a caveat. The alternative (a delete frees the version, and only an LF-19 pin protects a placement) is listed under "Options considered". |
| **6** | Who owns the surface core | **The transport never holds a core.** It hands the adapter `{ placementId, tree, manifest }` through `draw`; `/react` and `/dom` keep creating their own core and validating every arrival. | `/react` creates a staged core inside the adapter (`src/react/renderer.tsx:314`). A transport-owned core would mean two cores per surface, and the adapter's core is the one that must validate (law 2, §11 Rule 1). |

---

## D — What a render returns (backlog ×2; Task 2)

- **D.1** `renderPlacement` resolves `Result<Rendered>`:
  ```ts
  type Rendered =
    | { readonly served: Served; readonly skipped: true }
    | { readonly served: Served; readonly skipped: false; readonly patch?: TreePatch;
        readonly reset?: readonly LiveframeError[]; readonly migrated?: readonly LiveframeError[] };
  ```
- **D.2** `patch`, `reset` and `migrated` are facts of the call that produced them and leave `Served`. A skipped render (R6) is `{ served: previous, skipped: true }`, with `served` the very object passed in.
- **D.3** `Served` = `ServedRecord` minus `format`, plus the process-local `validator` and `manifest` (rule P.1). `manifest` is the verified package's frozen `pkg.manifest`, never a copy.
- **D.4** `Handled` becomes `{ served, actions, patch? }`: `patch` is the last render's patch when the call rendered and it was computable. `IntentArgs.publish` receives a `Rendered`, always `skipped: false`.
- **D.5** `Rendered` is built in one place, at the end of `renderLoaded`.

Worked example:

```ts
const r = await renderPlacement({ ...host, placementId: "inbox", catalogId, scope, viewer, context, previous });
if (!r.ok) return fail(r.errors);
if (r.value.skipped) return;                                   // nothing new: send nothing
send(r.value.patch && client.accepted === r.value.patch.base ? r.value.patch : r.value.served.tree);
```

## P — The served record and `reviveServed` (LF-28; Task 3)

- **P.1** The record, format `liveframe-served/1`, published as `schemas/served.json`:
  ```ts
  type ServedRecord = {
    readonly format: "liveframe-served/1";
    readonly placementId: string; readonly scope: string;
    readonly tree: UiTree; readonly key: string; readonly revision: number;
    readonly package: { readonly id: string; readonly version: string; readonly hash: string };
    readonly state: Json;
    readonly bound: Readonly<Record<string, { readonly source: string; readonly params: Json }>>;
  };
  type Served = Omit<ServedRecord, "format"> & { readonly validator: CompiledValidator; readonly manifest: Manifest };
  ```
  `toServedRecord(served)` returns a plain JSON copy. The schema-language definition lives in a new `src/formats/served.ts` (Task 3's tentative choice, decided here): the type is a format, the functions are `/host`'s, and the root export gains nothing.
- **P.2** `reviveServed(record, wiring): Promise<Result<Served>>` checks, in this order, and stops at the first failure:
  1. structure, field types and `format` (`invalid-document` at the field; an unknown format at `/format`);
  2. `installs[record.tree.catalogId]` exists (`catalog-mismatch` at `/tree/catalogId`);
  3. `wiring.store.getPackage(id, version)` (`not-found` at `/package`), its stored `hash` equals `record.package.hash` before any verification or cache lookup (`hash-mismatch` at `/package/hash`), then `verifyStoredPackage` through `wiring.verified`;
  4. compile the validator from that verified manifest and the install (register it as `validatorFor` does, so R9 reuses it for the same install object and package hash);
  5. `validator.validateTree(record.tree, { limits: runOptions.limits })` (errors under `/tree`), then `tree.revision === record.revision` (`invalid-document` at `/revision`); register the pair as `checkOffered` does, so the tree is not walked again on the first intent.
- **P.3** A failure is a typed error; nothing falls back to trusting the record. The host then renders with no `previous` (and a revision floor, §7.7 R7), which is always safe.
- **P.4** Because rule 3 requires the hash, a record is bound to content: a package replaced under the same version (after a delete, under the alternative to ruling 5) fails revive with `hash-mismatch`.
- **P.5** Revive runs no `admit` and reads no source: it builds a value. Every pipeline load still admits (§7.7 Rule 8), including the action path's load before `authorize`.
- **P.6** `key`, `state` and `bound` are data. A forged `key` can at most cause a skip that serves the record's own tree, which revive validated against the verified manifest; a forged `bound` changes what `dependents` returns, i.e. which placements the host re-renders. Neither grants anything (security table).

Worked example (`liveframe-served/1`):

```json
{ "format": "liveframe-served/1", "placementId": "inbox", "scope": "u-42", "revision": 7,
  "key": "sha256-…", "package": { "id": "inbox", "version": "1.2.0", "hash": "sha256-…" },
  "state": { "filter": "open" }, "bound": { "tasks": { "source": "tasks.list", "params": { "filter": "open" } } },
  "tree": { "surfaceId": "inbox", "catalogId": "app.ui@1", "revision": 7, "root": { "id": "r", "type": "column" } } }
```

## T — `ServedStore` (LF-28; Task 4)

- **T.1** The stored value is a `SessionRecord`, defined under `$defs` in `schemas/served.json` and covered by the same format id and stability rule:
  ```ts
  type SessionRecord = { readonly version: number; readonly served: ServedRecord; readonly actions: Actions };
  interface ServedStore {
    get(key: string): Promise<SessionRecord | undefined>;
    /** Atomically within one key: writes only when the stored `version` equals `expected` (`undefined`: none stored). */
    put(key: string, expected: number | undefined, next: SessionRecord): Promise<boolean>;
    delete(key: string): Promise<void>;
  }
  ```
- **T.2** **Amendment to Task 4:** the compare is on `version`, a positive integer the session sets to `expected + 1` (1 for the first write), not on the tree's revision. `handleIntent` can record an action outcome while its re-render fails (`{ ok: false, errors, actions }`), which changes `actions` and keeps the revision; comparing on the revision would let two such writers both win.
- **T.3** The key is an opaque string of 1 to 512 characters the host builds (`invalid-document` at `/key` otherwise). The guide's example: `JSON.stringify([viewerSession, placementId, scope])`, so two viewers never share a record. The key never comes from the browser as is.
- **T.4** `memoryServedStore()` copies on `put` and `get`. No eviction, expiry or size policy: those are the app's, and the guide says so.

Worked example:

```ts
const key = JSON.stringify([session.id, "inbox", scope]);
const ok = await servedStore.put(key, 3, { version: 4, served: toServedRecord(served), actions });
// false: someone wrote version 4 first; nothing was overwritten
```

## N — `createSession` (LF-28; Task 5)

- **N.1** `createSession(wiring, servedStore)` returns `{ render, intent, drop }`, functions only. It starts no timer, keeps no reference beyond its two arguments, and every call reads and writes through `servedStore`.
- **N.2** `render({ key, placementId, catalogId, scope, viewer, context, accepted?, surfaceId? })`:
  1. `get(key)`; when present, `reviveServed` and require `placementId` and `scope` to equal the request's. A failure raises `HostEvent` `session-unrevivable` (ids and errors only) and the record counts as absent.
  2. `renderPlacement` with `previous` = the revived `Served`, `actions` = the record's, and, without a usable record, `revision: (accepted ?? 0) + 1` so the first tree is not ignored as stale (§7.7 R7, §11).
  3. Skipped: no write. Answer no frame when `accepted === served.revision`, otherwise the whole tree (**amendment to Task 5**: a client that is behind, or new, must still get the tree of an unchanged render).
  4. Rendered: `put(key, version, { version: version + 1, served, actions })`. On `false`, re-read and go to step 1; at most four attempts, then `version-conflict` at `/key` with nothing written.
  5. Answer `{ rendered, frame? }` with the frame of rule F.1.
- **N.3** `intent({ key, origin, intent, viewer, context, accepted?, authorize, dispatch, dispatchTimeoutMs?, publish? })`:
  1. `get(key)`; absent or unrevivable is `not-found` at `/key`, with nothing authorised or dispatched. The client asks for the surface again.
  2. `handleIntent` with the revived `served` and the record's `actions`. The session wraps `publish`: each published `Rendered` (the `pending` frame) is written with a compare-and-set and, if written, handed to the host's `publish` as a `SurfaceFrame`. A lost compare there drops that frame and the call goes on: `handleIntent` contains a `publish` failure, and the effect is guarded by plan 044's `Store.claimIntent`, which the session passes through unchanged.
  3. After `handleIntent`, `put` the result. On a lost compare the effect is **never** repeated: the session re-reads, overlays the action entries this call changed onto the latest record's `actions` (within the 64-entry bound, oldest settled first out, as H7), renders against the latest record and writes again; at most four attempts, then `version-conflict` at `/key`. `setState` needs no overlay: its write is in the `Store`, so the re-render reads it.
  4. Answer `{ handled, frame? }`; the last frame follows rule F.1 from the last revision this call sent or the client's `accepted`.
- **N.4** `drop(key)` is `servedStore.delete(key)`. The host calls it when it replaces, deletes or disables a placement (§7.7 Rule 5).
- **N.5** Without `claimIntent` in the store, two replicas that both read one record can dispatch one intent twice, as two processes can today; the guide says so (§7.7 "Repeats").
- **N.6** Re-rendering other placements after an action (`dependents`) stays the host's: it calls `session.render` for each id. The session never lists records.

Worked example:

```ts
const session = createSession(host, servedStore);
const drawn = await session.render({ key, placementId: "inbox", catalogId, scope, viewer, context, accepted: 6 });
// drawn.value.frame: { placementId: "inbox", revision: 7, hash, patch } because the client holds 6
const handled = await session.intent({ key, origin, intent, viewer, context, accepted: 7, authorize, dispatch, publish: push });
```

Cost per request for a host with no in-process `Served`: one `ServedStore.get`, one package read (served by `verified` on a hit), one validator compile (the catalog half is already memoised module-wide in `compileValidator`; the manifest half is compiled per revive), one whole-tree validation, the render, and one `put`. Task 3 adds the bench row `reviveServed (agent-home, 679 nodes)`; Task 5 adds `session render (memoryServedStore)`. A host-owned validator cache is a Further Action only if the revive row calls for one.

## L — Loading in one round (LF-30; Task 6)

- **L.1** Once the placement is known and valid, `loadPlacement` starts the package read and the state read together, and reads the libraries of one dependency level together. The order of checks, and so which error wins, is unchanged; only the reads overlap.
- **L.2** Optional, untrusted:
  ```ts
  load?(requests: readonly { placementId: string; scope: string }[]): Promise<readonly (
    | { placement: Placement; package?: WidgetPackage; libraries: readonly WidgetPackage[]; state?: Json }
    | undefined)[]>;
  ```
  One entry per request, in order; `undefined` for a missing placement; `package` absent when the store lacks it; `libraries` is every pinned library the store found, transitively, in any order; `state` absent when none is stored. An answer of another length is `invalid-document` at `/load` for every request.
- **L.3** `loadPlacement` uses `load` when present, through one internal `read(store, id, scope)`, and verifies its answer exactly as separate reads: placement id (`invalid-document` at `/id`), the LF-19 pin before verification, identity, each pin looked up by `(id, version)` in `libraries` (`not-found` when missing, never a silent skip; `hash-mismatch` when different), state migrate or reset. The pin and `admit` run on both paths, never inside a store.

## G — A page in one round (LF-30; Task 7)

- **G.1** `renderPlacements(args, requests)`: `args` is the wiring plus one `viewer`; each request is `renderPlacement`'s per-placement arguments (`placementId`, `catalogId`, `scope?`, `context`, `actions?`, `previous?`, `revision?`, `surfaceId?`, `state?`). At most 64 requests (`limit-exceeded` at `/requests`). Resolves one `Result<Rendered>` per request, in order.
- **G.2** Loading: one `Store.load` call when present, else concurrent `loadPlacement` calls. Then bind every placement, call `resolve` **once** with every call of the page (rule 3: `id` = `JSON.stringify([index, alias])`, `placementId` set), and continue R5–R11 per placement. The runner is called through one internal helper, so plan 050's `Runner.renderMany` slots in.
- **G.3** One entry's failure is that entry's error. A `resolve` rejection fails every call of the page with the fixed message, as R4 does. An answer key the page did not ask for is ignored; a missing one is `failed`.

Worked example: two placements bind `tasks`; `resolve` receives
`[{ id: "[0,\"tasks\"]", placementId: "inbox", alias: "tasks", … }, { id: "[1,\"tasks\"]", placementId: "board", alias: "tasks", … }]` and answers `{ "[0,\"tasks\"]": …, "[1,\"tasks\"]": … }`.

## K — Tenancy (LF-33; Task 8)

- **K.1** The pattern: a factory returns a `Store` bound to one tenant, called per request, over one database. `Store` keeps no tenant argument.
- **K.2** `storeSuite({ create, tenants? })`: with `tenants(name)`, a case writes a package, a placement, state in two scopes and a style as tenant A, reads each by the same key and lists placements as tenant B, and expects nothing; then puts a different hash under the same `(id, version)` as B and expects success.
- **K.3** A scope string is not a tenant boundary (§7.4 "State scopes are host data"); the guide says so.

## Y — Listing and deletion (LF-33; Task 9)

- **Y.1** One page type for the three listings:
  ```ts
  type Page<T> = { readonly items: readonly T[]; readonly next?: string };
  listPlacements(query?: { slot?: string; cursor?: string; limit?: number }): Promise<Page<Placement>>;
  listPackages?(query?: { cursor?: string; limit?: number }): Promise<Page<{ id: string; version: string; hash: string }>>;
  listVersions?(id: string): Promise<readonly { version: string; hash: string }[]>;
  deletePackage?(id: string, version: string): Promise<void>;
  ```
  The field is `items` in all three (**amendment to Task 9**, which named `placements` and `packages`: one exported type shared by the methods, as its Code Quality criterion asks).
- **Y.2** Sorted by id (packages: id, then version, by code unit). `slot` filters by exact name. `limit` is an integer from 1 to 1,000 (`invalid-document` at `/limit`). Without `limit`, every match is one page (today's behaviour in the new shape). `next` is present only when more remain.
- **Y.3** A cursor is opaque. A store rejects one it cannot read with `invalid-document` at `/cursor`. The reference stores encode `{ after, slot }` as base64url JSON and reject a cursor used with another `slot`. A crafted well-formed cursor only moves where a listing starts: it reaches no record the listing would not.
- **Y.4** `deletePackage` removes one package body and nothing else, keeping a tombstone `{ id, version, hash }` (ruling 5): `putPackage` of another hash under it rejects with `version-conflict`, the same hash restores it, and `getPackage` and the listings treat it as absent. Loading a placement whose package was deleted is `not-found` at `/widget`.

## F — The frame and the transport (LF-62; Task 10)

- **F.1** One frame type, in `/surface`, shared by the session and the transport:
  ```ts
  type SurfaceFrame = { readonly placementId: string; readonly revision: number; readonly hash: string } &
    ({ readonly tree: UiTree; readonly manifest: Manifest } | { readonly patch: TreePatch });
  ```
  The session sends `patch` only when the client's `accepted` equals `patch.base` and `hash` equals the package hash of the base; otherwise `tree` with `manifest`.
- **F.2** `createTransport({ placements, send, request, draw, report? })` in `@arnilo/liveframe/surface` returns `{ receive, onIntent, accepted }`. It imports no DOM, `fetch` or framework API, and defines no wire encoding.
  - `receive(frame: unknown)`: not a frame, or a tree frame without `manifest`, or an unknown placement → ignored and `report`ed. A tree frame with a new `surfaceId`, or a higher revision, replaces the view. A patch frame applies with `applyPatch` only when its base is the held revision and its `hash` the held hash; otherwise the transport calls `request(placementId)` once and ignores that placement's patches until a tree arrives or the request settles. A frame at or below the held revision of the same surface is ignored.
  - `draw({ placementId, tree, manifest })` hands the result to the adapter. If it returns `false` (the surface rejected the tree), the held view does not advance.
  - `onIntent(placementId)` returns the function an adapter passes to `<Surface onIntent>` or `createRenderer`; it calls `send(placementId, { intent, origin, accepted: accepted() })` and resolves or rejects when `send` does, so plan 044's emit queue sees when an emit settled. It never forwards `navigate` (plan 047).
  - `accepted()` is `Record<placementId, revision>` of what was drawn.
- **F.3** The last valid view stays drawn when the stream stops, when a frame is malformed and while a tree is awaited: the transport only ever draws a tree it applied.
- **F.4** Until plan 046 (LF-35) moves it to `validatePatched`, the patch step is one function using `applyPatch`.

Worked example: held revision 5; frames arrive `patch(base 6 → 7)`, then `tree(7)`. The patch does not apply (base 6 is not held), `request("inbox")` is called once, the view stays at 5, and the tree at 7 replaces it.

---

## Declaration changes (for `register-0.5.0.json`)

| Declaration | Entry | Task |
|---|---|---|
| `Served` (no `patch`, `reset`, `migrated`; adds `manifest`) | `changed` | 2 |
| `renderPlacement` (resolves `Result<Rendered>`), `Handled` (adds `patch?`), `IntentArgs.publish` (receives `Rendered`) | `changed` | 2 |
| `Rendered` | `added` | 2 |
| `ServedRecord`, `toServedRecord`, `reviveServed`, `validateServedRecord`, `schemas/served.json` | `added` | 3 |
| `ServedStore`, `SessionRecord`, `memoryServedStore`, `servedSuite` | `added` | 4 |
| `createSession`, `HostEvent` `session-unrevivable` | `added` (`HostEvent` `widened`) | 5 |
| `Store.load` | `widened` | 6 |
| `SourceCall` (`id`, `placementId`), `renderPlacements` | `widened`, `added` | 7 |
| `storeSuite` (`tenants`) | `widened` | 8 |
| `Store.listPlacements` | `changed` | 9 |
| `Page`, `Store.listPackages`, `Store.listVersions`, `Store.deletePackage` | `added` / `widened` | 9 |
| `SurfaceFrame`, `createTransport` | `added` | 10 |

## Subpaths

| Shape | Subpath |
|---|---|
| `Rendered`, `ServedRecord`, `toServedRecord`, `reviveServed`, `validateServedRecord`, `ServedStore`, `SessionRecord`, `memoryServedStore`, `createSession`, `renderPlacements` | `/host` |
| `Store.load`, `listPlacements`, `listPackages`, `listVersions`, `deletePackage`, `Page` | `/store` |
| `servedSuite`, `storeSuite({ tenants })` | `/conformance` |
| `SurfaceFrame`, `createTransport` | `/surface` (host-API-free) |

## New inputs and what checks them (laws 2 and 4)

| Input | Who can write it | What checks it | On failure |
|---|---|---|---|
| `ServedRecord` / `SessionRecord` from a `ServedStore` | The host's own backend; never the browser (the key is the host's, T.3) | `reviveServed` (P.2): shape and format, install, package by `(id, version)` with the record's hash, validator compiled from the **verified** manifest, whole-tree validation, revision; `actions` validated as on every render (§8) | Typed error (`invalid-document`, `catalog-mismatch`, `not-found`, `hash-mismatch`, tree errors); the session raises `session-unrevivable` and renders afresh above the client's revision |
| `SurfaceFrame` in the browser | The network, anyone on the path | The transport: shape, placement, revision order, patch base and hash; then the adapter's core validates every tree (§11 Rule 1) | Ignored and reported; the last valid view stays |
| A posted intent through the transport | The browser | Unchanged: `checkOffered`, confirmation, claim, `authorize` on the host (§7.7) | As today |
| A page cursor | The caller of `listPlacements` / `listPackages` | The store: decodes or rejects | `invalid-document` at `/cursor`; a well-formed forged cursor reaches nothing a listing would not |
| A `Store.load` answer | The store (untrusted, §7.4 Rule 1) | `loadPlacement`, exactly as for separate reads (L.3) | The same typed errors as separate reads |
| A batched `resolve` answer | The host's resolver | Keyed by the library-built `id`; unknown keys ignored, missing ones `failed`; each value fitted to its source's `result` schema | That call's `failed` envelope, or that placement's `render-failed`; never another placement's |

No path compiles a validator from anything a record, frame or store answer holds except a package that passed `verifyStoredPackage` with the expected hash.

## Spec wording (applied in this task)

- **§7.7 Rule 1**, appended: "A host that keeps the served surface outside the process stores it as a `ServedRecord` in a `ServedStore` it creates and passes in; `createSession` reads and writes only through that store and serialises writers with its compare-and-set, so the state lives there, never in the library."
- **§14**, the second bullet's storage parenthesis becomes "(the reference stores in §7.4 and the memory `ServedStore` in §7.7 are not one)", and a new bullet: "Transport protocols, wire encodings, viewer sessions and their identity. The `/surface` transport (§11) applies frames an app delivers; it opens no connection and stores no credential."

## Options considered and rejected

- **An in-process lock map in `createSession`.** It is the state Rule 1 forbids, and it does not serialise two replicas.
- **Persist the compiled validator.** It is closures, not data.
- **Carry the manifest on the record and compile from it.** Ruling 2.
- **Skip tree validation on revive.** The store is not trusted (§7.4 Rule 1), and `checkOffered` would validate on first use anyway.
- **Sign records (an HMAC over the record).** Keys and their rotation are the app's; the record lives in the host's own backend, which the browser never writes, the same trust as `Store`. Revive's checks bound what a forged record can do to what widget code could do.
- **Compare `ServedStore.put` on the tree's revision or on canonical JSON.** Revision: rule T.2. Canonical JSON: a record holds a tree of up to 1 MiB.
- **Batching `resolve` with a nested answer `{ [placementId]: { [alias]: … } }` or an array in call order.** Both change every host's `resolve` for a feature only page renderers use; an array also turns a misordered answer into silent cross-placement data. Ruling 3 is additive.
- **Keep `listPlacements(): Placement[]` and add `pagePlacements`.** Ruling 4.
- **`deletePackage` frees the version (no tombstone).** Simpler for a store, but `putPackage` would then accept new content under an old `(id, version)`, and an unpinned placement or a stored record loads it; only LF-19 pins protect. Ruling 5 keeps the invariant instead.
- **`deletePackage` refuses while a placement references the package.** The store would scan placements, and reference rules are the app's approval policy.
- **A transport that owns a core, or ships `fetch`/SSE/WebSocket code.** Ruling 6; transport protocols are the app's (§14).

## Amendments to later tasks

1. **Task 2:** `Handled` gains `patch?` and `publish` receives `Rendered` (D.4); `Rendered` is a union on `skipped` (D.1).
2. **Task 3:** the record's schema-language definition is `src/formats/served.ts` (P.1). Revive also registers the tree with `checkOffered`'s validated set (P.2 step 5).
3. **Task 4:** compare on `SessionRecord.version`, not the revision (T.2); the key is bounded to 512 characters (T.3); `SessionRecord` is defined in `schemas/served.json` under the same format id.
4. **Task 5:** a skipped render answers the whole tree to a client that is behind (N.2 step 3); a lost compare after the effect overlays the call's action entries on the latest record (N.3 step 3); the unrevivable record raises `session-unrevivable`; an intent with no usable record is `not-found` at `/key`.
5. **Task 6:** a `load` answer of the wrong length is `invalid-document` at `/load` (L.2).
6. **Task 7:** `SourceCall` gains `id` and `placementId`, answers are keyed by `id`, and `renderPlacement`'s `id === alias` (ruling 3); at most 64 requests per page (G.1).
7. **Task 9:** the page field is `items` (Y.1); `deletePackage` keeps a tombstone (Y.4); the reference cursor binds the slot (Y.3). The plan's handoff "after `deletePackage`, the pin is the only protection" no longer holds and is amended.
8. **Task 10:** `createTransport` takes `placements` and an optional `report`, and `draw` may return `false` (F.2).

## As shipped

Recorded by Task 11. Where a task departed from the rules above, the task's notes in the plan give the reason; the code and spec follow the forms below.

- **P.2 (Task 3).** Revive checks the record's envelope with `validateServedEnvelope`, which checks `tree` only as an object, and leaves the tree to the compiled validator, so a tree is walked once. The verified manifest's `(id, version)` must also equal the record's (`invalid-document` at `/package`). Verification errors are reported under `/package`.
- **T.3 (Task 4).** The key's 1 to 512 characters are counted in code points, as scopes are, not UTF-16 units.
- **N (Task 5).** `SurfaceFrame` is defined and exported from `/surface` in Task 5, because the session answers it. A session record is read with `validateSessionEnvelope` and then revived; revive errors are reported under `/served`. `IntentArgs.publish` gains a second argument, the frame's `actions`. A lost compare is retried at most four times, then `version-conflict` at `/key`.
- **L.3 (Task 6).** A call that brings its own `state` (the `setState` path) reads separately and never calls `Store.load`, since `load` would add the state read. The reference stores build `load` from their own reads (`loadByReads`), awaited in `loadPlacement`'s check order so the same error wins.
- **G (Task 7).** A store that rejects (an I/O failure) rejects the whole `renderPlacements` call, as it rejects `renderPlacement`; a typed refusal fails only its own placement. A malformed `load` answer is `invalid-document` at `/load/<i>`.
- **K (Task 8).** `storeSuite`'s `tenants` case is registered last, and two `tenants` calls with one name open the same tenant.
- **Y (Task 9).** The reference cursor is base64url of ASCII-only JSON `{ after, slot? }`, with `after` the last key as an array, and must re-encode to itself. `fileStore` sorts by the ids its file names decode to, reads only the page's files, and fails a listing on a file whose record id is not the one its name encodes (`invalid-document`). Tombstones live at `tombstones/<id>/<version>.json`. `listVersions` is unpaged.
- **F (Task 10).** `TransportReport` has three kinds: `frame-ignored` (`malformed` or `unknown-placement`), `patch-failed` and `request-failed`; a gap is not reported, since `request` is the response. A frame at or below the held revision is ignored without a report. F.4's patch step is `patched` in `src/surface/transport.ts`. No `navigate` intent exists yet, so plan 047 adds the transport's refusal with the intent.

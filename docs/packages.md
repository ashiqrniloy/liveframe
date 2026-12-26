# Packing, storing and running widgets

A widget package is an immutable module, manifest and set of scenarios. Pack it,
store it, place it, then load and render it on the app's backend. **Widget code
never runs in the browser (law 1): send only the validated UI tree to the page.**
`pack()`, `verifyPackage()` and `loadPlacement()` never execute widget code.

**Neither reference runner is a sandbox** ([security model](security.md)). In-process code can reach its host;
a worker bounds time and crashes without restricting what code can access. Run
only trusted code with these runners. For hostile code, use an isolated `Runner`
([`quickjsRunner()`](#choosing-a-runner) or your own) for both preview and production.

The package is pre-1.0. To preview drafts before publishing, see the
[preview guide](preview.md). Start with the
[SDK guide](sdk.md) for authoring and the [format guide](formats.md) for the
catalog, capabilities and manifest contracts.

See the [conformance guide](conformance.md) for store factories, persistence
checks and registration with Bun, Vitest or Jest.

## Pack a draft and render a stored placement

This backend example expects three host-provided values:

- `draft`: `{ files, entry, manifest, scenarios }`. `files` maps relative names
  to source strings, including the generated primitives; `entry` names a file
  with a default widget export. The manifest declares the widget's id, version,
  schemas, data bindings and allowed actions.
- `options`: `{ catalog, capabilities, surfaceId, revision }`. Use installed,
  validated catalog and capabilities documents, a nonempty surface id and a
  nonnegative integer revision.
- `dir`: the directory for this host's persistent records, with one writing
  process. Use a separate directory per tenant if the app has multiple tenants
  ([one store per tenant](#one-store-per-tenant)).

The example stores a scenario's inputs to demonstrate a reload. In production,
the app resolves data and context as the current viewer; scenario data grants
no authority.

```ts
import type { Result } from "@arnilo/liveframe";
import { pack, verifyPackage } from "@arnilo/liveframe/pack";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { loadPlacement } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const pkg = value(pack(draft, options));
value(verifyPackage(pkg, options)); // Also verifies packages received from elsewhere.
const scenario = pkg.scenarios[0];
if (!scenario) throw new Error("A package needs a scenario");
const store = fileStore(dir);
await store.putPackage(pkg);
await store.putPlacement({
  id: "home",
  slot: "home.main",
  widget: { id: pkg.manifest.id, version: pkg.manifest.version },
  params: scenario.params,
});
await store.putState("home", "", scenario.state ?? pkg.manifest.initialState);

const loaded = value(await loadPlacement(fileStore(dir), "home", options));
const inputs = {
  params: loaded.params,
  state: loaded.state,
  context: scenario.context,
  data: scenario.data,
};
const tree = value(await inProcessRunner().render(loaded.package, inputs, options));
// Send tree to the browser through the app's transport.
const worker = workerRunner();
try {
  const workerTree = value(await worker.render(loaded.package, inputs, options));
  if (JSON.stringify(workerTree) !== JSON.stringify(tree)) throw new Error("Runner trees differ");
} finally {
  worker.close();
}
```

`pack()` and `verifyPackage()` are synchronous and return
`Result<WidgetPackage>`. `loadPlacement()` and `Runner.render()` return promises
of results. Handle `{ ok: false, errors }` before using `value`: errors carry
`kind`, `pointer` and `message`, with at most 20 package/load errors. The helper
above throws to stop this example; an app can display pointed errors instead.
Store writes and reads return promises and can reject; handle storage failures
at the app's boundary as well. `loadPlacement` converts malformed-record errors
to results but lets other I/O failures reject.

## Template packages

A template widget ([spec §7.6](spec.md#76-template-widgets)) packs without files or imports:

```ts
const pkg = pack({ template, manifest, scenarios }, { catalog, capabilities });
```

`pack()` validates the template against the manifest and the install documents (`unknown-name` for a wrong data path, `invalid-prop` for a type mismatch, with pointers under `/template`), checks the scenarios as for code, never transpiles, and hashes `{ format, manifest, template, scenarios }`. A package holds exactly one of `code` and `template`. `verifyPackage()`, the stores, `loadPlacement()` and `renderKey()` need no change.

Render it with any runner. `templateRunner()` from `@arnilo/liveframe/preview` renders template packages only, loads no code and needs no isolation, so it is the one to give untrusted authors; a code package is `invalid-document` at `/code`. `limits.steps` bounds the evaluation. A runner built on the kit calls `renderTemplatePackage(pkg.template, inputs, { catalog, capabilities, manifest: pkg.manifest, surfaceId, revision })`. All runners return the same tree for the same package and inputs.

## Scenarios and import rules

A package requires 1–64 scenarios, each with a unique, nonempty name of at most
128 Unicode code points, `params`, `context`, `data`, and optional `state`.
Omitting state uses the manifest's initial state. Params, state and context
must fit their manifest schemas; data must contain exactly the manifest's source
keys and fit the capabilities' source result schemas. Packing checks scenarios
without rendering them. Render each scenario separately to check its UI.

For a source using the optional [`sourceOutcome`](formats.md#optional-source-outcomes)
convention, expand a seed scenario before packing:

```ts
import { outcomeScenarios } from "@arnilo/liveframe/pack";

const expanded = outcomeScenarios(
  { name: "full", params: {}, context: {}, data: { queue: { status: "ok", value: [] } } },
  { source: "queue", manifest, capabilities },
);
if (!expanded.ok) throw new Error(JSON.stringify(expanded.errors));
// Pass expanded.value as the draft's scenarios to pack() or preview.update().
```

`source` is the manifest's local alias; `manifest` supplies its `sources` map,
and `capabilities` supplies the result schema. The helper returns
`Result<readonly Scenario[]>` in the order `ok`, `unauthorized`, `unavailable`,
`stale`, `failed`, named `full.ok`, `full.unauthorized`, and so on. It preserves
params, context, optional state and every other source. It reuses the seed's
validated `value` for `ok` and emits only `status` for each failure. The seed
must be a valid envelope containing a `value`, including when its status is a
failure; the helper does not invent a payload for arbitrary schemas.

Unknown aliases or capabilities return `unknown-name` at `/source`. A result
schema outside the helper's exact shape returns `invalid-document` there;
recognition survives JSON serialization. Invalid seed data and generated names
also return typed errors. Nothing is resolved or authorized, and expansion does
not replace `pack()`'s complete scenario checks or its 64-scenario limit.

Packing transpiles reachable TS/TSX files and links relative imports into one
ES module. Only `@arnilo/liveframe/sdk`, `/sdk/jsx-runtime` and
`/sdk/jsx-dev-runtime` may remain as imports. Non-SDK imports and re-exports,
`require`, dynamic imports and `import.meta` fail with `forbidden-import`;
syntax errors use `transpile-failed` with a file and line in the pointer.
Widget modules evaluate synchronously, so top-level `await`, `for await` and
`await using` outside a function fail with `invalid-document` (`/files/entry.tsx/3`, expected
"a synchronous module: no top-level await"). A module that suspended there could
hold a runner forever, so the rule is checked at pack and again at verification
(`/code/3` for a linked package). Inside functions, `async` code is ordinary and
the renderer never waits for it.
Unresolved relative imports and cycles are rejected. Import/export bindings
are snapshots rather than live bindings; widgets must be pure. Linked code is
bounded to 1 MiB of UTF-8.

`validateScenario()` and `validateWidgetPackageShape()` check structure only.
Use `pack()` or `verifyPackage()` for manifest, scenario, import and hash checks.
Verification re-parses code and checks both rules even when the hash matches.

## Integrity, versions and rollback

The hash is `sha256-` followed by 64 lowercase hexadecimal digits. It covers
canonical JSON of `{ format, manifest, code, scenarios }`, excluding `hash`:
recursive UTF-16 key ordering, no whitespace, ECMAScript number serialization,
unchanged array order and Unicode, then UTF-8 and SHA-256. Non-JSON values,
non-finite numbers and lone surrogates are rejected. Repacking identical input
produces the same hash; changing a scenario also changes it. The package ships
language-neutral vectors under `conformance/hash/`: each accepted vector is
`{ value, canonical, sha256 }`, and the library's `hash-vectors.test.ts` runs it
through the canonicaliser and hash. RFC 8785 Appendix B's number table and the
rejected-input cases are pinned there for other implementations.

**A hash checks integrity, not signatures, origin or approval.** Anyone who
changes content can calculate a new hash. The app owns provenance, review and
authorization; import restrictions do not isolate executable code.

An `(id, version)` names exactly one hash. A same-hash `putPackage` is a no-op;
a different hash under the same pair rejects with `version-conflict`. Give
changed content a new version.

A rollback names a revision. Give each placement write a `revision` and write it
with `putPlacementIf(next, current)`, so two writers cannot lose an update; a
store with `placementHistory` keeps each record it replaced. To roll back, write
an earlier record as the next revision:

```ts
const [earlier] = (await store.placementHistory?.("queue", { limit: 1 }))?.items ?? [];
if (earlier) await store.putPlacementIf?.({ ...earlier, revision: current + 1 }, current);
```

This restores the earlier `widget` reference, `params` and the rest of the
record, and reads or writes no state. Loading checks that the returned package
identity matches the reference. Loading an older widget version may still
migrate or reset a stored state that no longer fits, just as an upgrade can.
Without these optional methods, update the placement's `widget` reference
yourself and serialise the writers.

## Overrides for one scope

An override changes one placement for one scope, such as an organisation or a
user, and leaves the base record alone, so "what did this organisation change"
has an answer. The record is `{ placementId, scope, revision, set }`, and `set`
may hold `params` (top-level keys), `widget`, `slot`, `order` and `hidden`; it
can never set `id`, `bind`, `revision` or state. Write one with
`putOverrideIf(next, current)`, which follows the same revision rule as
`putPlacementIf`.

Your app decides which scopes apply to a viewer, most general first, and passes
that chain to the load:

```ts
import { diffPlacement, loadPlacement, resolvePlacement } from "@arnilo/liveframe/store";

const chain = ["org:acme", "user:17"]; // from your session, never from the browser
const loaded = await loadPlacement(store, "queue", install, { chain });

// Or merge yourself, and show a reviewer what the overrides change:
const resolved = resolvePlacement(base, (await store.getOverrides?.("queue", chain)) ?? [], chain);
if (resolved.ok) console.log(diffPlacement(base, resolved.value)); // [{ pointer: "/params/columns", before, after }]
```

A later scope wins per field, and per top-level key of `params`: a key's whole
value is replaced, never merged deeply. `id`, `revision` and `bind` always come
from the base. The merged record is checked like a stored placement, and the
load checks its params against the resolved widget's schema; a merge that does
not fit is the load's error and never falls back to the base. A placement with
`hidden: true` is one your host does not draw. `diffPlacement` never compares
`revision` or state. An override grants nothing: who may write one is your
app's approval.

## Upgrading the catalog

A new catalog version can break packages you already stored: a removed kind, a prop that became required, a narrowed schema. Find out before you ship it:

1. `classifyCatalogChange(prev, next)` (see [formats](formats.md)) says what changed and at what level. A `major` result needs a new `catalogId`, and every manifest that names the old id then fails `verifyPackage` with `catalog-mismatch`: those packages need repacking.
2. `checkPackages` says what it breaks. It takes the package documents you keep (the `Store` interface has no listing, so you pass them) and returns one `{ id, version, hash, ok, errors }` per package:

```ts
import { checkPackages } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";

const report = await checkPackages(installedPackages, { catalog: next, capabilities, runner: templateRunner() });
for (const entry of report.filter((entry) => !entry.ok)) console.log(entry.id, entry.version, entry.errors);
```

Every package is verified. With a `runner`, every scenario is also rendered and its tree validated on the host, and errors point at `/scenarios/<n>…`. Nothing is stored or changed, and no runner is defaulted: `templateRunner` needs no sandbox, but a code package renders only through the runner you trust to run it, and without a `runner` code packages are verified only, so a removed kind that only their code uses stays invisible. Pair the runner with the package, as the CLI does: `checkPackages(templates, { …, runner: templateRunner() })` and `checkPackages(code, { …, runner: yourRunner })`.

Scenario checks request exception diagnostics. A widget failure can carry up to 1,000
characters of untrusted exception text in `error.debug`, which can include scenario inputs.

3. Decide per package: repack it against the new catalog under a new version, place an older version on the old catalog, or retire it. Changing code is an author's act; the report feeds that work.

For a `fileStore` directory, the CLI wraps the same report (Bun):

```sh
liveframe check-packages <store-dir> --catalog next-catalog.json --capabilities capabilities.json
```

It prints the JSON report, exits 1 when any package fails and 2 when the catalog or capabilities are invalid. It renders template packages with `templateRunner` and only verifies code packages, because the CLI never runs widget code.

`liveframe check` answers a wider question: is every document I have stored still valid? It walks any directory of JSON documents, validates each with its format's install validator (chosen by its `format` field), and in a `fileStore` layout also checks placements, style records and states. Packages are verified, never run. The catalog and capabilities are needed for every format checked against them:

```sh
liveframe check <dir> --catalog catalog.json --capabilities capabilities.json
```

The two flags go together, or neither is given. Without them, catalogs, capabilities,
placements, states, served records and the fields of style records are checked, but a
style record's theme or design-system body is not, and a theme, design system, manifest,
template or package fails with "needs --catalog and --capabilities". A theme or design
system uses only the catalog. To check those alone, a valid empty capabilities file is
`{ "format": "liveframe-capabilities/1", "sources": {}, "actions": {} }`.

The files are the catalog and capabilities your host will install, as JSON. A starter
ships its catalog as a file (`@arnilo/liveframe-starter/dist/catalog.json`). A host that
builds its catalog or capabilities in code, such as a starter catalog plus its own
primitives, writes the validated values out: they are plain JSON documents. Run it from
the code you are upgrading to, since that is what each document is checked against:

```ts
import { capabilities, catalog } from "./app.ts"; // your validated Catalog and Capabilities

await Bun.write("catalog.json", JSON.stringify(catalog, null, 2));
await Bun.write("capabilities.json", JSON.stringify(capabilities, null, 2));
```

It prints `{ file, format, ok, errors, migration? }` for each document. `migration` names the migration-guide heading of a documented break that explains the error. Without `migration`, no release break explains it: the document itself is wrong, so fix it at the error's pointer using that format's docs (a bad `/widget/hash`, for example, is a [pin](#loading-and-state-resets) to copy from the package). 0.5.0 registers no break that reaches a stored document, so its failures never carry `migration`, and `liveframe migrate` prints "nothing to migrate". A file with no known `format` and no store position is reported as `skipped`, not as valid. It exits 1 when any document fails and 2 on a usage error or an invalid catalog or capabilities.

## Upgrading a widget package

A new version of a widget can ask for more than the one you placed: a new action, another data source, the
right to navigate. `classifyPackageChange` tells you what changed, in three parts, so you can send each to the
reviewer it needs. It classifies and approves nothing; it runs no widget code, renders nothing and hashes nothing.

```ts
import { classifyPackageChange } from "@arnilo/liveframe/pack";

// prev and next: two verified packages of one widget; capabilities: your validated document.
const change = classifyPackageChange(prev, next, capabilities);
if (!change.ok) throw new Error(JSON.stringify(change.errors));
const { privilege, contract, content } = change.value;

const escalates =
  privilege.actionsAdded.some((action) => action.confirm || action.irreversible) ||
  privilege.sourcesAdded.length > 0 ||
  privilege.sourcesRebound.length > 0 ||
  privilege.navigate === "added";
const breaks = [contract.params, contract.state, contract.context, contract.local].some(
  (part) => part.level === "breaking",
);

if (escalates) holdForSecurityReview(change.value);
else if (breaks || contract.exports.removed.length) holdForOwnerReview(change.value);
else if (content.code || content.scenarios) holdForCopyReview(change.value);
else approve(next);
```

- **Privilege** lists every action and source alias `next` adds and `prev` lacks, each added action with the
  `confirm` and `irreversible` flags your capabilities give it, removed actions and aliases, re-bound aliases
  (another source, or other bound params), the `navigate` opt-in and the library pins added, removed or re-pinned.
- **Contract** gives `params`, `state`, `context` and `local` each a `level`: `breaking` when a value valid under
  `prev` may be invalid under `next` (the rule [`classifyCatalogChange`](formats.md) uses for props), `compatible`
  for any other difference and `none` for none, with `reasons`. Beside `state`, `migrateState` says whether `next`
  declares a [migration](#migrating-state-across-versions); whether it recovers a given stored state is known only by
  loading it. Added and removed `urlState` keys and library `exports` are listed too.
- **Content** says whether the code or template, the scenarios, `description`, `meta`, `initialState` or
  `initialLocal` changed.

The report holds names, flags, ids, versions, hashes, levels and reasons, never a value from `meta`, scenarios or
code, so you can log it. The same inputs give the same canonical JSON. Two packages with a different
`manifest.id` or `catalogId` are `invalid-document`; an action of `next` your capabilities do not declare is
`undeclared-action` at `/manifest/actions/<i>`, and an alias bound to an undeclared source is `unknown-name` at
`/manifest/sources/<alias>/source`, as at install.

The flags come from your one capabilities document, so an action both versions request always has the same flags.
A flag you change in the capabilities document is your own change, and this report does not show it.

### Checking placements against the new version

`rebasePlacement` from `/store` tells you whether each placement still fits the new version, before you write it.
It runs the checks a load runs, with no store, no runner and no I/O. The upgrade loop is: classify the change,
rebase each placement, apply your own approval, then write with `putPlacementIf`.

```ts
import { diffPlacement, rebasePlacement } from "@arnilo/liveframe/store";

// overrides: this placement's overrides; readers: the placements whose `bind` names it (`linked` from /host).
const result = rebasePlacement(placement, next, { overrides, readers });
if (!result.fits) flagForReview(placement.id, change.value, result.review); // pointers to what no longer fits
else if (await approved(change.value, diffPlacement(placement, result.placement))) {
  const expected = placement.revision ?? 0;
  const wrote = await store.putPlacementIf?.({ ...result.placement, revision: expected + 1 }, expected);
  if (!wrote) retry(); // another writer changed the placement: read it and check again
}
```

A placement that fits comes back with `widget` set to `{ id, version, hash }` of the new package and every other
field unchanged, `revision` too: you bump it in the write. One that does not fit comes back with at most 20 errors:

- params that miss the new params schema, at `/params…`. A bound key's `default` is checked with them; a bound key
  without one is read at each load, so its absence is not reported;
- each override whose merged params miss it, at `/overrides/<scope>/set/params…`, unless the base has the same
  error. An override that sets `widget` pins its own version and is not checked;
- a `bind` key the new params no longer declare (`unknown-name` at `/bind/<key>`);
- for each reader, a bound state path the new state no longer declares (`unknown-name` at
  `/readers/<id>/bind/<key>/state`).

A package of another widget is `invalid-document` at `/widget/id`. "Fits" is not approval: it says the next load
will pass its checks, not that you want what the version asks for. A layout's slot names show only when it renders,
so check a new layout version in [preview](preview.md) too.

## Stores and custom implementations

Import `Store`, `Placement` and `StyleRecord` as types from
`@arnilo/liveframe/store`; import `WidgetPackage` from `/pack` and `Json` from
`/sdk`. A store holds one host-defined scope and implements these async methods:

| Method | Result | Contract |
| --- | --- | --- |
| `putPackage(pkg)` | `Promise<void>` | Preserve an existing same-hash package; reject a second hash for `(id, version)` with a `LiveframeFailure` (`version-conflict`). |
| `getPackage(id, version)` | `Promise<WidgetPackage \| undefined>` | Return the stored package, or `undefined` if absent. |
| `putPlacement(placement)` | `Promise<void>` | Store `{ id, slot, widget: { id, version, hash? }, params }` by id, keeping every field. |
| `getPlacement(id)` | `Promise<Placement \| undefined>` | Return one placement by key, or `undefined` if absent. Never lists. |
| `deletePlacement(id)` | `Promise<void>` | Remove the placement and its state in every scope. |
| `listPlacements(query?)` | `Promise<Page<Placement>>` | Return `{ items, next? }`: placements sorted by id, filtered by exact `slot` when given. `limit` is an integer from 1 to 1,000 (`invalid-document` at `/limit`); without it every match is one page. `next`, present only when more remain, resumes after the last id as `cursor`; reject a cursor you cannot read with `invalid-document` at `/cursor`. |
| `putState(placementId, scope, state)` | `Promise<void>` | Store any JSON value, including `null`, for this placement and scope. |
| `getState(placementId, scope)` | `Promise<Json \| undefined>` | Read only this scope; distinguish absent state from JSON `null`. |
| `putStateIf(placementId, scope, expected, next)` (optional) | `Promise<boolean>` | Atomically write `next` only if the stored state equals `expected` by canonical JSON (`undefined`: none stored); resolve whether it wrote. `handleIntent` uses it for `setState`. |
| `load(requests)` (optional) | `Promise<(answer \| undefined)[]>` | For each `{ placementId, scope }`, in order: `{ placement, package?, libraries, state? }`, with every library the package pins (theirs too), or `undefined` for a missing placement. One round trip; `loadPlacement` uses it when it needs the stored state and verifies the answers like separate reads. |
| `listPackages(query?)` (optional) | `Promise<Page<{ id, version, hash }>>` | Package identities sorted by id, then version, by code unit, paged like `listPlacements`. Never bodies. |
| `listVersions(id)` (optional) | `Promise<{ version, hash }[]>` | Every stored version of one id, sorted by version. |
| `deletePackage(id, version)` (optional) | `Promise<void>` | Remove one package body and nothing else, keeping a tombstone `{ id, version, hash }`: another hash under it still rejects with `version-conflict`, the same hash restores it, and reads and listings treat it as absent. |
| `putStyle(style)` | `Promise<void>` | Store `{ kind, id, version, body }`; kind is `theme` or `designSystem`. |
| `getStyle(kind, id, version)` | `Promise<StyleRecord \| undefined>` | Return a style record, or `undefined` if absent. |

`memoryStore()` from `/store` implements this interface for ephemeral hosts and
tests. Both reference stores isolate stored records from caller mutation.
`fileStore(dir)` from `/store/fs` keeps one JSON file per record, writing a
same-directory temporary file and renaming it atomically. Temporary files are
ignored by listing. Record paths are `packages/<id>/<version>.json`,
`placements/<id>.json`, `states/<id>.json` (shared scope), `states/<id>/<scope>.json` (named scope),
`styles/<kind>/<id>/<version>.json` and `tombstones/<id>/<version>.json` (a deleted package's identity). Path segments encode every UTF-8 byte except
lowercase ASCII letters, digits, `_` and `-` as `%XX`, preventing traversal and
case collisions. An id may be 128 code points, which can encode to more than the
255-byte `NAME_MAX` (128 CJK code points is 384 bytes), so a segment whose
encoded form exceeds 200 bytes is stored as `~` plus the lowercase SHA-256 hex of
its UTF-8 bytes — 65 bytes, and it cannot collide with an escaped name because
`~` is always escaped. Listing sorts by the id each escaped name encodes, reads
a hashed name's record to learn its id, and then reads only the requested page; a
record whose id is not the one its name encodes fails the listing as
`invalid-document`. This layout is part of the 0.1.x compatibility promise:
a store written by one release opens in the next. It assumes one writing process;
it is not a multi-process database or a transaction across records. Within that
process its `putStateIf` runs each compare and write in turn.

For your own database, implement `Store` with the same conflict, copy, missing
record and deletion rules. Implement `putStateIf` as one conditional update (for
example `UPDATE … WHERE state = $expected`, or an insert that fails when a row
exists for `expected: undefined`) if more than one process writes state. Implement `load` when your backend can
fetch a placement, its package, its pinned libraries and its state in one query: `loadPlacement` then needs one round
trip instead of two or more. Return what is stored, unchecked; `loadPlacement` verifies it. Enforce the package hash rule atomically in your
backend. Keep tenant scoping, authorization and active style selection in the
app ([one store per tenant](#one-store-per-tenant)). Stores persist records without validating their semantics; treat every
read as untrusted. `validatePlacement`, `validateState` and `validateStyleRecord`
are structural checks; validate installed themes/design systems separately.

State scopes are host-selected strings of at most 128 Unicode code points, with
no pattern; `""` means shared state. Invalid scopes reject with `LiveframeFailure`
carrying `invalid-document` at `/scope`. A custom store that cannot isolate a
scope must reject it rather than read or overwrite shared state. Scope strings
grant no authority. Deletion removes every scope, including orphan state.

Run the public store suite against a fresh, empty scope for each case:

```ts
import { storeSuite } from "@arnilo/liveframe/conformance";

for (const c of storeSuite({ create: () => myStoreInNewScope() }))
  test(c.name, c.run, c.timeout);
```

For persistent stores, supply `reopen(store)` to open the same scope again and
check persistence. The suite returns runner-independent cases; failures are
`ConformanceFailure` errors with `rule`, `spec` and bounded `details`.

### List placements in pages

Fill a slot from `listPlacements({ slot })`, and page with the cursor it returns:

```ts
let page = await store.listPlacements({ slot: "home.main", limit: 50 });
const placements = [...page.items];
while (page.next) {
  page = await store.listPlacements({ slot: "home.main", limit: 50, cursor: page.next });
  placements.push(...page.items);
}
```

A cursor belongs to the listing that returned it: use it with the same `slot`.
In your own store, encode the last key returned rather than an offset, so a
placement added or removed between pages never makes the listing repeat or skip
one. `listPackages` pages the same way; `deletePackage` keeps a tombstone, so a
deleted `id@version` can be restored with the same content but never reused for
other content.

### One store per tenant

`Store` has no tenant argument. A multi-tenant host keeps one factory that
returns a `Store` bound to one tenant, and calls it per request with the tenant
its own authentication established, never one the browser sent. Over a
database, the bound store adds the tenant to every key it reads and writes;
with `fileStore`, give each tenant its own directory. Package versions are per
tenant: two tenants may hold different content under one `(id, version)`. A
state scope is not a tenant boundary: scopes separate state within one
tenant's placement, and a scope string grants nothing.

```ts
const storeFor = (tenant: string): Store => postgresStore(pool, tenant); // your own
const store = storeFor(session.tenant); // per request

for (const c of storeSuite({ create: () => storeFor(crypto.randomUUID()), tenants: storeFor }))
  test(c.name, c.run, c.timeout);
```

With `tenants`, the suite adds `store_tenants_cannot_read_each_others_records`:
it writes a package, a placement, state in two scopes and a style as one
tenant, reads each as a second tenant, and fails on anything it finds. Two calls
with one name must open the same tenant; the suite picks fresh names each run.
The library enforces nothing here: the case is a test your factory can fail.

## Loading and state resets

`loadPlacement(store, id, { catalog, capabilities }, { scope?, state?, verified? })` reads that one placement
with `getPlacement()`, then checks its structure, package identity and integrity,
manifest and scenarios, params, and stored state. It never lists placements, so a
malformed sibling record cannot block a load; loading the malformed record itself
reports `invalid-document`.

A placement may pin the content it was approved with: set `widget.hash` to the
package's `hash`. `loadPlacement` compares the stored package's `hash` with the
pin before it verifies anything or consults the `verified` cache, and refuses a
difference as `hash-mismatch` at `/widget/hash`. Without a pin, a store that
returns different content under the same `id@version` with a recomputed hash is
accepted, because the hash then only proves the record is consistent with itself.
The pin is the `hash` of the package you approved: the `hash` field of its stored
document, of the package `pack()` returns, or of `pack_draft`'s answer in
`liveframe mcp`. Copy it; never type or derive one by hand. A pin that is not
`sha256-` and 64 lowercase hex digits is `invalid-document` at `/widget/hash`.
`packageHash(pkg)` from `/pack` recomputes a package's hash from its content, to
check a copy:

```ts
await store.putPlacement({
  id: "home",
  slot: "home.main",
  widget: { id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash },
  params: {},
});
```

The fourth argument is optional. The scope defaults to `""`; pass a host-selected
scope for viewer-specific state:

```ts
await store.putState("home", "viewer:42", { count: 4 });
const loaded = await loadPlacement(store, "home", options, { scope: "viewer:42" });
```

For repeated loads, share a host-owned verification cache across stores of one
installation:

```ts
import { verifiedPackages } from "@arnilo/liveframe/store";
const verified = verifiedPackages({ max: 256 });
const loaded = await loadPlacement(store, "home", options, { verified, scope: "viewer:42" });
```

The cache holds verified, deeply frozen packages and evicts the least recently
used entry when full. `max` defaults to 256 and must be a positive safe integer;
invalid values throw `LiveframeFailure` with `invalid-document` at `/max`.
Its `get`/`set` methods are trusted host operations; only insert verified frozen
packages. Discard the cache to release its entries.

Entries are keyed by `(id, version)` and the canonical JSON of `catalog` and
`capabilities`. When both installation documents are deeply frozen, that
installation part of the key is canonicalised once per pair and memoised;
documents that are not deeply frozen are canonicalised on every call. A load
looks up the cached package for `(id, version, install)` and checks deep
equality (`sameJson`, value for value at every depth) against the stored record.
On a hit, `loadPlacement` returns the cached frozen object without hashing,
parsing or shape-checking the record, and the reference runners reuse its hash
verification by object identity. Any record that differs in any value or depth
misses the cache and takes the full `verifyPackage` path, so a tampered package
is still `hash-mismatch`. Placement identity, params and scoped state checks
still run on every load; omitting `verified` keeps full verification on every
load.

An own `state` property bypasses `getState` and uses the same validation and reset
rules. `{ state: undefined }` explicitly selects initial state without reading
stored state. For hosts that do not store state, import `verifyPlacementInputs`
from `/store` and call `verifyPlacementInputs(verifiedPackage, { params, state })`.
It returns `Result<{ params, state, reset?, migrated? }>`; first verify the package with
`verifyPackage`. Invalid params reject; neither helper writes a reset or a migrated state back.

It returns `{ package, params, state, reset?, migrated? }` inside a successful result:

- Missing state uses `manifest.initialState`, without `reset`.
- Invalid or incompatible state uses initial state and includes the bounded
  validation errors in `reset`. Inspect and report that field to the user.
- When the manifest declares `migrateState` (see below), incompatible state is
  migrated first: `state` is the migrated state and `migrated` holds the
  validation errors of the stored state it replaced, with no `reset`. A
  migration that fails or does not fit the schema falls back to the reset.
- The loader never writes the reset or the migrated state back. The app decides
  whether to persist the returned state with `putState`.
- A missing placement/package is `not-found`; invalid params are `invalid-prop`;
  malformed records are `invalid-document`; changed hashed content is
  `hash-mismatch`. Other verification failures pass through without fallback.

Loading does not resolve production data or context; the host supplies those
inputs for each render. Loading also does not execute the package.

Two pure helpers cover that per-render glue; neither resolves data or grants
authority. `bindSources(manifest, capabilities, { params, state, context })` from
the root export returns each data key's `{ source, params }` with its bindings
resolved and checked against the source's parameter schema, ready for the host's
own authorised read ([format guide](formats.md#manifest)). `renderKey({ hash,
catalogId, params, state, data, context, actions })` from `/pack` is the re-run cache key
of spec §8: the SHA-256 of those inputs in canonical JSON (an absent `actions`
hashes as `{}`), so a key that is unchanged lets the host skip the re-run and the transfer.

```ts
const bound = value(bindSources(pkg.manifest, capabilities, { params, state, context }));
const data = await resolveAll(bound, viewer); // the host's own resolver
const key = renderKey({ hash: pkg.hash, catalogId: catalog.catalogId, params, state, data, context, actions });
```

## Migrating state across versions

A placement that moves to a new widget version keeps its stored state, and that
state may no longer fit the new `state` schema. Without help it is reset to
`initialState`. A manifest can instead say how to carry the old state forward:

```jsonc
// version 2 replaced `filter: "mine" | "all"` with `scope: { owner: string | null }`
"migrateState": {
  "scope": { "$cond": [
    { "$eq": [{ "$path": "previous.filter" }, { "$lit": "mine" }] },
    { "$lit": { "owner": "me" } },
    { "$lit": { "owner": null } }
  ] }
}
```

- `migrateState` maps a key of the `state` schema to a [template expression](templates.md).
  The only name it can read is `previous`, the stored state, so it cannot see
  data, params, context or the host. Install rejects an unknown key (`unknown-name`),
  a bad expression or an expression that reads any other name.
- It runs only when a stored state fails the schema. The loader starts from
  `initialState`, overlays each evaluated key, and accepts the result only if it
  fits the schema. Keys you do not list take their initial value; nothing is copied
  implicitly, so list every key whose old value should survive.
- A success returns the migrated `state` and `migrated` (the stored state's
  validation errors), with no `reset`. A stored value that is not JSON, an
  expression that fails and a result that does not fit all fall back to the
  reset, so migration never makes a load fail.
- Template and TSX widgets use it alike; it needs no runner. It is part of the
  manifest, so it is part of the package hash, and loading never writes the
  migrated state back: persist `state` with `putState` if you want to.

## Share components between widgets

A component several widgets use can travel with each package (bundle the file into every draft) or be packed once as a **library** that the widgets import. The second keeps an updated component from meaning a repack of every widget from source you may no longer keep.

A library is an ordinary code package. Its manifest lists `exports`, the names it offers; its default export is still a widget, which renders its scenarios as a gallery to review:

```tsx
// cards/entry.tsx
export { TaskCard } from "./task-card.tsx";
export { default } from "./gallery.tsx";
```

```ts
const cards = value(pack({ files, entry: "entry.tsx", manifest: { …, id: "acme.cards", version: "3.1.0", exports: ["TaskCard"] }, scenarios }, install));
```

A widget imports the names with an exact `(id, version)` and passes the library package to `pack()`:

```tsx
import { TaskCard } from "liveframe:lib/acme.cards@3.1.0";
```

```ts
const home = value(pack({ files, entry: "home.tsx", manifest, scenarios }, { ...install, libraries: [cards] }));
home.manifest.dependencies; // [{ id: "acme.cards", version: "3.1.0", hash: cards.hash }]
```

- Imports are named only. A default or namespace import, a re-export, a name the library does not export (`unknown-name`) and a library you did not supply (`not-found`) are rejected, with the file and line.
- The library's code is not copied into the widget. The widget's code gets one line per library after the SDK lines, and `pack()` records `manifest.dependencies` itself: exact `{ id, version, hash }` pins, never ranges, so a widget's tree is a function of its hash and the hash covers the pins. If you write `dependencies` in the draft, it must equal what the code imports.
- A library may import other libraries. The graph under a package holds at most 32 libraries, is at most 4 deep and has no cycle, and a package has at most 16 direct dependencies and one version of each library id.
- `verifyPackage(pkg, { …install, libraries })` also checks each pin against the supplied library (`not-found`, `hash-mismatch`), that the names the code reads are exported, and that every library in the graph verifies. Without `libraries` it checks that the code's library lines are exactly the manifest's pins. A template package uses template libraries instead (below).
- A library is data until a runner links it. `loadPlacement` reads the pinned libraries from the store and returns them as `libraries`; the reference runners load each by its hash, once, before the widget (see below).

**Move a widget to a new library version** without its source:

```ts
const next = value(pack(newCardsDraft, install)); // acme.cards@3.2.0
const home2 = value(rebindDependencies(home, { libraries: [next], version: "1.0.1" }));
```

`rebindDependencies` returns a new frozen package with its own version and hash. The code is the same bytes apart from the version in each library line, so nothing is transpiled again. It needs one supplied package for each dependency id, and refuses with `unknown-name` when a name the code reads is no longer exported. Run `verifyPackage` with the libraries to check the result against your install, then place it like any new version.

**Run a widget that has dependencies.** `loadPlacement` returns `libraries` next to `package` (each pin read by `(id, version)`, verified, and required to have the pinned hash), and `renderPlacement` passes them on. With the runner directly:

```ts
const loaded = value(await loadPlacement(store, id, install, { verified }));
await runner.render(loaded.package, inputs, { ...options, libraries: loaded.libraries });
```

`inProcessRunner` and `workerRunner` match every pin to a supplied library (`not-found` when one is missing, `hash-mismatch` when the hash differs or a library's content no longer matches its own hash), load each library once by hash, dependencies first, and link the widget's `liveframe:lib/…` lines to those modules. Libraries count toward `maxModules` and `maxPackages`. With warm modules a widget that imports its components renders within 5% of the same widget with them bundled in. A preview session or `liveframe mcp` takes the same libraries from the host as a `libraries` option, so a draft that imports one packs and renders in preview exactly as the installed widget will ([preview](preview.md#run-a-session-on-the-backend), [MCP](mcp.md#libraries)). A runner you write links the lines itself: `linkPackage(code, resolve)` calls `resolve("liveframe:lib/<id>@<version>")` for each, and you return the module your sandbox loaded for that library (see [Build a runner with the kit](#build-a-runner-with-the-kit)).

### Share template components between widgets

A template package can be a library too: list in `exports` the components of its own template that it offers. It keeps its `root` and its scenarios, which render it as a gallery. Another template uses an exported component as `$use: "<libraryId>/<Component>"` and passes the library to `pack()`:

```ts
const rows = value(pack({ template: rowsTemplate, manifest: { …, id: "acme.rows", version: "1.0.0", exports: ["TaskRow"] }, scenarios }, install));
const home = value(pack({ template: homeTemplate, manifest, scenarios }, { ...install, libraries: [rows] }));
home.manifest.dependencies; // [{ id: "acme.rows", version: "1.0.0", hash: rows.hash }]
```

```json
{ "$use": "acme.rows/TaskRow", "with": { "task": { "$path": "task" } } }
```

- `pack()` records one exact pin per library id the template's `$use` names name, from the libraries you supply: none supplied is `not-found` at the `$use`, two versions of one id is `invalid-document`, and a name the library does not export (its internal components included) is `unknown-name` at the `$use`. A name in `exports` that is not one of the library's components is `unknown-name` at `/manifest/exports/<i>`.
- An imported component is checked and expanded as if declared in your template: against your catalog and manifest, seeing only its params. Its own `$use` of an internal component resolves inside its library. An error inside it is reported at your `$use`, with the library and its pointer in the message.
- The 64-component bound covers your own components and every imported one your template reaches, and the 16-deep `$use` bound counts every hop across packages. The library graph rules above apply as for code.
- Code and template packages do not mix: a template that pins a code library, or code that imports a template library, is `invalid-document` at `/manifest/dependencies/<i>`. A library made for another catalog is `catalog-mismatch` there.
- A template package with no `<libraryId>/` use records no `dependencies`, so its hash is what it was.
- `verifyPackage` without `libraries` checks that each prefixed `$use` names a pinned library (so `loadPlacement` can verify the package before it reads the libraries); with them it walks the graph and then checks each imported component in place. `loadPlacement` returns the libraries, and `templateRunner()`, `inProcessRunner()`, `workerRunner()` and `quickjsRunner()` take them as `options.libraries`, checking each pin's hash before anything expands. `checkPackages(packages, { …install, libraries, runner })` verifies and renders against them, and `generateTemplateSchema(catalog, { libraries })` lists the names an agent may `$use`.

## Choosing a runner

| Runner | Runs author code | Isolation | Limits | Cost per render (agent-home, 679 nodes) | Use it for |
|---|---|---|---|---|---|
| `templateRunner()` (`/preview`) | No | None needed: a template is data | `limits.steps`; a late return is `limit-exceeded` | 1.5 ms | Template widgets, including from authors you do not trust |
| `inProcessRunner()` (`/preview`) | Yes, in your realm | None | A late return is `limit-exceeded`; cannot stop a loop | 1.7 ms | Tests and code you wrote |
| `workerRunner()` (`/preview/worker`) | Yes, in a worker | None: the worker reaches what the process reaches | Terminates on timeout or crash | 6 ms | Trusted code that may misbehave |
| `quickjsRunner()` (`@arnilo/liveframe-runner-quickjs`, Bun only) | Yes, in QuickJS | No host API in the realm; the host validates the tree | Memory, stack, soft deadline, then a hard kill of the child process | 80 ms (`reuse: "none"`); 47 ms (`reuse: "package"`); 1.3 ms for a one-node widget with `reuse: "package"` | TSX from authors or agents you do not trust |

Route by package kind: templates to `templateRunner()`, hostile TSX to `quickjsRunner()`, code you trust to the worker or in-process runner. Figures are medians on one Linux machine under light load (`bench/runner.bench.ts`); a fresh `quickjsRunner()` also spends about 16 ms starting its child process, and the first render in a new child costs 100 ms or more more (engine warm-up). The default `timeoutMs` is 250 ms for that reason: a render that must succeed on a cold child should not be given less.

```ts
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";

const runner = await quickjsRunner({ memoryBytes: 64 << 20, stackBytes: 256 << 10, timeoutMs: 250 });
const result = await runner.render(pkg, inputs, { catalog, capabilities, surfaceId: "home", revision: 1 });
runner.close(); // kills the child process
```

`quickjsRunner()` verifies the hash and library pins on the host before anything reaches the child, validates every tree the child returns, and recovers after a kill: the next render starts a new child. Prove any runner you write with `runnerSuite()` ([conformance guide](conformance.md)); `quickjsRunner()` passes it with `isolation: true`. What it does and does not protect is in the [security model](security.md#what-the-quickjs-runner-isolates).

`memoryBytes` (default 64 MiB, at most 2 GiB) is everything one runtime may use: the engine and the kit take about 8 MiB, and the rest is for the inputs and what the widget holds. The inputs' JSON takes about three times its size. A render that needs more is `limit-exceeded`, so raise the option for a trusted widget with large data. The memory never goes below 16 MiB, which the engine needs to start.

Deeply freeze `catalog` and `capabilities`, as for the verified-package cache ([Loading and state resets](#loading-and-state-resets)). `quickjsRunner()` then serialises the pair once and sends it to its child once, under a key that later renders name; a replacement child gets it with its first render. On `agent-home` that removes 33 KB of the 104 KB each render sent. A pair that is not deeply frozen is serialised and sent with every render, as before. With `reuse: "none"` each new runtime still parses the configuration. The child keeps at most 32 configurations; a render whose key it evicted is sent again with the configuration, once. The host validates every tree with its own install, so a wrong configuration in the child can only produce a tree the host rejects.

One child renders one widget at a time, so by default a render held in one native call stalls every render behind it by up to `timeoutMs` + 100 ms plus the replacement child's start. A multi-user host passes `concurrency`:

```ts
const runner = await quickjsRunner({ concurrency: 4, reuse: "package", timeoutMs: 250 });
```

The runner then owns four children, each with its own queue, limits and memory, each killed and replaced on its own. A render goes to an idle child, then to the shortest queue; with `reuse: "package"` it prefers, among equals, a child that already holds the package's runtime, and `maxRuntimes` applies per child. `renderMany` spreads a batch across the children, and `close()` stops all of them. Measured (`bench/runner.bench.ts`): a second render asked for while one is held answers in 53 ms at `concurrency: 2`, against 473 ms at 1. One hostile widget now holds one child; as many held at once as there are children still stall the rest, so keep `timeoutMs` low for untrusted authors. Prove a pool of your own with `runnerSuite({ concurrent: true })`.

Throughput, 48 renders started together on one runner with a deeply frozen install (`bench/runner.bench.ts`, 16 logical CPUs, load average 27 from other work, so absolute figures are low; wall time, renders per second):

| `reuse` | Widget | `concurrency: 1` | 4 | 16 |
|---|---|---:|---:|---:|
| `"none"` | one node | 4.7 | 22.9 | 17.1 |
| `"none"` | `agent-home` | 3.1 | 13.3 | 18.5 |
| `"package"` | one node | 550 | 1,211 | 1,735 |
| `"package"` | `agent-home` | 9.2 | 23.2 | 30.9 |

Over two runs at load 20–27, four children gave 2.3 to 4.9 times one child's renders per second (the bench checks at least 2 on a host with 8 or more CPUs). The exception is the one-node widget with `reuse: "package"`, at 1.9 to 2.2 times: its render takes about 2 ms, mostly the host's own work. Sixteen children added much less than four did, and in some rows they were slower: the machine had few idle cores, and the host still validates every tree on its own thread, which more children do not spread. Size `concurrency` to the cores you can give the runner.

## Runner limits and ownership

`Runner` and `RunnerOptions` are types from `/preview`. A custom runner implements
`render(pkg, inputs, options): Promise<Result<UiTree>>`, where inputs are the SDK's
`WidgetProps` (`params`, `state`, `data`, `context`). Options require `catalog`,
`capabilities`, `surfaceId` and `revision`, with optional `limits` and `timeoutMs`.

Reference runners compile and cache validators, then use the SDK's validated
render path. Before loading anything they check that `pkg.hash` matches the
package's content. Deeply frozen packages may reuse that check; mutable transport
packages are rehashed. A mismatch is `hash-mismatch` and nothing is loaded.
They do not validate the documents themselves, so still call
`verifyPackage` on received packages or use `loadPlacement` before running one.
Modules are cached by hash, and validators per catalog identity, capabilities
identity and hash, keeping the 64 most recently used. Replace configuration
objects when their contracts change.

- `inProcessRunner({ maxModules? })` uses a default 100 ms elapsed-time check. It
  reports `limit-exceeded` after slow code returns; it cannot interrupt an infinite loop.
  Loaded modules cannot be unloaded, so it bounds them: `stats().modules` reports
  the loader's process-wide module count, and once that reaches `maxModules`
  (default 256) a package whose hash is not loaded yet is refused with
  `limit-exceeded`, while loaded packages still render. A host with unbounded
  drafts should use the worker runner, which recycles its worker.
- `workerRunner({ timeoutMs?, maxPackages?, startTimeoutMs? })` serializes requests in one lazy
  worker, with a
  default 100 ms render deadline (`timeoutMs`) that starts when the request is posted to a ready worker, so worker startup does not count against a render's budget. Per-render `timeoutMs` overrides
  that default. Worker startup is bounded separately by `startTimeoutMs` (default 5,000 ms); a worker that is not ready in time is terminated and fails the render with `render-failed` ("Worker did not start"). The effective render timeout applies to module evaluation and rendering inside the worker.
  Timeout terminates the worker and returns `limit-exceeded`;
  crashes return `render-failed`. The next request starts a fresh worker (again excluding its boot from the render deadline).
  Inputs and trees cross by structured clone. Call `close()` to release it;
  active, queued and future requests then settle as `render-failed`.
  Every tree the worker returns is validated again on the host against the
  request's manifest, and only that request's id is accepted: a result with no
  pending render, the wrong id or a second answer for one id terminates the
  worker and fails the pending render with `render-failed`. A tree the host
  rejects returns the host validator's errors and starts a fresh worker. It
  restarts the worker once `maxPackages` distinct hashes have been loaded (64 by
  default), because loaded modules cannot be unloaded. Host re-validation costs
  0.9 ms median (2.3 ms p95) on the 679-node agent-home tree, about 15% of a
  5.9 ms worker render on the same machine: budget it per render, and note that
  the host keeps one compiled validator per package hash, so repeated renders
  re-validate only. One worker still serves
  every package, so a hostile widget can answer a later render with a tree valid
  for that render's manifest: run hostile drafts in your own isolated runner.

`limits` supports the SDK's node (5,000), depth (64) and UTF-8 tree byte
(1,048,576) defaults. Bad modules and non-function default exports are
`render-failed`; SDK validation failures pass through. Module evaluation is
raced against `timeoutMs`, so a hand-built package whose top-level await never
settles returns `limit-exceeded` (the worker runner terminates it instead). A
synchronous loop still cannot be interrupted. Reference runners use the SDK's
default error bound; `maxErrors` is not a `RunnerOptions` field.

The reference loader uses dot-escaped `data:` URLs and resolves only canonical
linker SDK headers from the library's own installation. Hand-written packages
with non-canonical SDK imports can pass verification but fail module loading;
use `pack()` output with the reference runners. Source-checkout behavior is
verified on Bun 1.4.2; published-build loader/worker resolution remains a
release gate. Browser-target bundle checks prove the host-free module boundary,
not permission to run widgets in a browser.

## Build a runner with the kit

`@arnilo/liveframe/runner-kit` is the in-sandbox half of a runner, for a host that
runs packages in its own sandbox. It has pure functions and no host APIs; both
reference runners use them.

`linkPackage(code, resolve): Result<string>` prepares `pkg.code` for the sandbox's
module loader. `pack()` starts the code with one line per SDK specifier it uses,
exactly:

```js
import * as __lf_sdk0 from "@arnilo/liveframe/sdk";
import * as __lf_sdk1 from "@arnilo/liveframe/sdk/jsx-runtime";
import * as __lf_sdk2 from "@arnilo/liveframe/sdk/jsx-dev-runtime";
```

The numbers count from 0 in order, the specifiers are those three, and each appears
at most once. `linkPackage` replaces each specifier with `resolve(specifier)` (a URL
or whatever specifier your isolate imports) and returns every other byte unchanged.
Code without such lines is returned as it is. A package that imports libraries
(see [Share components between widgets](#share-components-between-widgets)) has one more
line per library after the SDK lines, exactly
`import * as __lf_lib0 from "liveframe:lib/acme.cards@3.1.0";`, numbered from 0, each
library once; `resolve` receives that `liveframe:lib/<id>@<version>` specifier and returns
the module your sandbox loaded for the library, which you load before the widget. A line that starts
`import * as __lf_sdk` but differs from the form above, skips a number or repeats a
specifier is an `invalid-document` error at `/code`. Only the header is examined, so
a hand-written import of the SDK further down is left bare for your loader to
reject.

```ts
const linked = linkPackage(pkg.code, (specifier) => `sandbox:${specifier}`);
```

`renderModule(widgetDefault, inputs, { catalog, capabilities, manifest, surfaceId,
revision, limits?, maxErrors? })` renders the module's default export once and
returns the same `Result<UiTree>` as the SDK's `render()`. It is synchronous and
caches the compiled validator, keyed by the manifest and bounded to the 64 most
recent manifests per catalog and capabilities pair. A widget that throws, or a
default export that is not a function, is `render-failed`. It does not time the
render; your sandbox does.

To show several scenarios of one package, pack once and render each scenario with
its own inputs: the module loads once and the validator is cached. Validate each tree
you receive on the host, whatever sandbox produced it.

When crossing into your sandbox costs more than a render (a child process, an IPC hop),
also implement the optional `renderMany(jobs)`: `renderPlacements` then sends a page's
renders in one call. Answer one `Result<UiTree>` per job, in job order, and let a job that
fails, is stopped or is killed change no other job's answer. Your host half still validates
each tree. `renderAll(runner, jobs)` from `@arnilo/liveframe/preview` is what the host calls:
it falls back to one `render` per job, and fails every job of a batch answer that throws,
is not an array or has the wrong length. Prove it with `runnerSuite({ renderMany: true })`.

```ts
const runner: Runner = {
  render: (pkg, inputs, options) => sandbox.render(pkg, inputs, options),
  renderMany: (jobs) => sandbox.renderBatch(jobs), // one crossing; one answer per job, in order
};
```

Validate it with `validatorFor({ catalog, capabilities, manifest, urlHosts? }, pkg.hash)`,
where `pkg.hash` is the package's verified hash. It returns the one validator this copy of
the library keeps for that package under those install documents, the same object
`renderPlacement` uses at R9, so a tree your host half accepted is not walked a second
time there, and a new viewer compiles nothing. A tree validated with any other validator,
or passed on as parsed JSON, is walked again by the host.

```ts
import { validatorFor } from "@arnilo/liveframe/runner-kit";

const tree = validatorFor({ ...install, manifest: pkg.manifest }, pkg.hash).validateTree(JSON.parse(text), { limits });
```

The kit is not an isolation boundary: it runs wherever you call it, with that
realm's authority, and it never belongs in the browser. Isolation is your sandbox's
job.

What the kit costs with no sandbox around it, so you can subtract it from your runner's
total and see what your sandbox adds (`bench/runner-kit.bench.ts`; Bun 1.4.5, Linux, AMD
Ryzen 9 PRO 7940HS, 16 logical CPUs, load average 12–14 from other work, so read the
figures as upper bounds; CPU time, median of 9). "First" is a new configuration: parse
the catalog, capabilities and manifest, compile the validator and render. "Warm" is a
render on the cached validator.

| Scenario | Nodes | First | Warm | Warm per node |
|---|---:|---:|---:|---:|
| A one-node widget | 1 | 2.1–2.7 ms | 0.010 ms | 10 µs |
| `agent-home` / `ready` | 679 | 11–13 ms | 3.2–5.9 ms | 4.8–8.8 µs |
| `agent-home` / `host-ready` | 123 | 2.4–5.3 ms | 0.94–0.99 ms | 7.6–8.1 µs |
| `core-queue` / `full` | 473 | 4.3–5.4 ms | 2.0–2.9 ms | 4.3–6.2 µs |
| `harness` / `ready` | 216 | 2.2–3.7 ms | 0.95–2.1 ms | 4.4–9.9 µs |

`runner-kit.bundle.js` costs the same: across every scenario its warm renders summed to
0.997 times the subpath's in an interleaved run (the bench's gate is 1.10). The QuickJS
runner's warm `reuse: "package"` render of `agent-home` is about 50 ms on the same host,
so almost all of it is the sandbox: the engine, the copy of inputs and tree across the
process boundary, and the host's own validation.

To measure your installed copy, check out the repository at the tag of your installed
version, run `bun install` and `bun run build`, then run the bench without the source
condition: `bun bench/runner-kit.bench.ts`. It then loads `@arnilo/liveframe/runner-kit`
and `runner-kit.bundle.js` from `dist/`. With `--conditions liveframe:source` it measures
the checkout's source and a bundle built from it.

### Embed the single-file bundle

A sandbox with no module resolution (an isolate, a worker with an empty
`node_modules`, a build service's VM) can take the kit as one file instead:
`@arnilo/liveframe/runner-kit.bundle.js`, which is `dist/runner-kit.bundle.js` in the
installed package. It is one minified ES module (about 57 KB, 19 KB gzipped) that
contains the SDK, the validator, `renderModule` and `linkPackage`, and it imports
nothing: no dynamic `import()`, no `import.meta`, no relative or bare specifier and no
`node:` or `bun:` reference. The archive gate parses it to check that.

Its one namespace answers all three SDK specifiers, so link a package's header to the
bundle itself and load both as modules:

```js
// Node: node --experimental-vm-modules; any isolate with ES module support works alike.
const kit = new vm.SourceTextModule(bundleText, { identifier: "kit", context });
const linked = kit.namespace.linkPackage(pkg.code, () => "kit"); // after kit.evaluate()
const widget = new vm.SourceTextModule(linked.value, { identifier: "widget", context });
// Link widget's one request to kit, then evaluate. widget.namespace.default is the widget.
kit.namespace.renderModule(widget.namespace.default, inputs, { catalog, capabilities, manifest, surfaceId, revision });
```

Create the JSON inputs in the sandbox's realm: pass JSON text across the boundary
and call `JSON.parse` inside the context that loaded the bundle. In particular,
a manifest parsed outside that context is rejected as `invalid-document` at
`/manifest` with a message naming the other realm. Plain objects must use the
validator's own `Object.prototype` or a `null` prototype; matching the shape of
another realm's prototype does not make an object acceptable.

[`vm-bundle.mjs`](https://github.com/ashiqrniloy/liveframe/blob/main/scripts/release/fixtures/vm-bundle.mjs)
is the complete version, run by `runner-bundle.test.ts` on Node 26 in a fresh `vm`
context with no `process`, `require` or `Bun`, and it checks the tree against the
SDK's `render()`.

To snapshot an isolate, evaluate the bundle once, keep the module namespace, and call
`renderModule` per render; the validator cache lives in that namespace, so a snapshot
taken after a first render keeps the compiled validators. Pass the catalog,
capabilities and manifest as plain JSON created in the sandbox's realm each time.
The bundle is the same code the subpath ships, so it is as trusted as your sandbox
makes it: it is not an isolation boundary, and the host validates every tree it gets back.

### Validate without rendering

A host that only validates data can load
`@arnilo/liveframe/validator.bundle.js` (`dist/validator.bundle.js` in the archive).
It is one self-contained ES module with all the root exports, including
`compileValidator`, `checkOffered`, the install validators and recipe resolver.
It needs only ES2022 globals and has no SDK render path, `renderModule` or
`linkPackage`. Keep it separate from the runner kit in a validating isolate,
where widget code never runs.

```js
import * as lf from "@arnilo/liveframe/validator.bundle.js";
const validator = lf.compileValidator({ catalog, capabilities, manifest });
const checked = validator.validateTree(tree);
if (checked.ok) lf.checkOffered(checked.value, origin, intent, validator);
```

In a sandbox with no module resolution, load the bundle text as an ES module
and keep its namespace. Parse transported inputs with `JSON.parse` inside that
context so they belong to its realm.
[`vm-validator.mjs`](https://github.com/ashiqrniloy/liveframe/blob/main/scripts/release/fixtures/vm-validator.mjs)
shows the complete Node VM harness; the tests compare its corpus validation and
accepted/forged intent results with the root module in a bare context.

### Draw without a browser

`@arnilo/liveframe/surface.bundle.js` (`dist/surface.bundle.js` in the archive) is one
self-contained ES module with the root exports and everything from `/surface`. A client
that embeds a JavaScript engine loads it to validate trees, keep local state, raise
intents and read a design as values. It needs no host API: the app passes timers and
intent ids in. It has no SDK, `renderModule` or `linkPackage`, so it never runs widget code.

Load the text as an ES module, keep the namespace, and pass documents as JSON text that is
parsed inside the engine. Load it once: a validator from a second copy is not recognised.

## Executable proof

[`phase-2-loop.test.ts`](https://github.com/ashiqrniloy/liveframe/blob/main/src/__tests__/phase-2-loop.test.ts) runs this guide's
code block verbatim with the agent-home fixture, then independently proves
reproducible packing, persistence through a fresh file store and parity with
direct SDK rendering through both runners. It covers every proof scenario,
version conflicts, tampering, malformed records, invalid params, reported state
resets, inert packing/loading and worker timeout recovery. No screenshot is
needed to verify this backend path.

Package and outcome-scenario results are deeply frozen owned copies. Prepare hashed metadata before packing and keep approval data outside the package. See [the ownership migration](migration-0.3.md#packages-are-deeply-frozen).

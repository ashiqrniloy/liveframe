# What 0.5.0 gives adopters

0.5.0 is unreleased. Use the [migration guide](migration-0.5.md) for upgrade steps and the [compatibility policy](compatibility.md#the-050-gate) for what this minor may break. Sections refer to the [specification](spec.md). The [scope decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-2209-release-0-5-0-scope.md) lists each item's plan. A row is filled by the task that ships it. A row with no API has not shipped.

| Item | Problem | Shipped API or behavior | Spec | Limit |
|---|---|---|---|---|
| LF-19 | A placement cannot pin a package's content. | A placement's `widget.hash` (optional, `sha256-` and 64 lowercase hex digits) pins the package content. `loadPlacement`, and so `renderPlacement` and `handleIntent`, compare it with the stored package's `hash` before verification and the `verified` cache, and refuse a difference as `hash-mismatch` at `/widget/hash`. To pin, set `widget.hash` to the approved package's `hash`; a custom store must keep the field (`storeSuite`). `HostWiring.admit({ id, version, hash }, viewer)` is called for the package and each library after verification and before any runner call, state write or `dispatch`, in `renderPlacement` and `handleIntent`; anything but `true` (a rejection or throw too) is `not-admitted` at `/widget` or `/manifest/dependencies/<i>` with a `load-failed` event. Handle `not-admitted` by name where you switch on `kind`; `kind` is open. | §7.4, §7.7 | One string comparison per load. An unpinned placement loads as before, so a recomputed hash under the same `id@version` is still accepted. `admit`: one call per package and library per load; none without the hook. An action with `admit` adds one placement load before `dispatch`. |
| LF-20 | URL props have no host constraint. | `url: { schemes, relative?, hosts? }`: `hosts` lists one to 64 lowercase ASCII hosts or `*.` wildcard forms, and a value with a scheme must then be `scheme://host[:port]` with a listed host, or it is `invalid-prop` at the prop. Userinfo, backslashes, missing slashes, percent-encoded, non-ASCII or empty hosts, IPv6 literals and unlisted IPv4 spellings are rejected. Relative references are governed by `relative` alone. None. To narrow a catalog's URL props, add `hosts` to their `url` rule; that is a catalog major for an installed catalog. One deployment narrows every `url` rule without changing the catalog with `urlHosts` on `compileValidator`, an `Installs` entry (passed to the runner as `RunnerOptions.urlHosts`), `createPreview`, `createAuthoring` or `renderModule`: a value with a scheme must also name a listed host, a rule's own `hosts` is intersected, never widened, and `[]` allows no absolute URL. Generated JSON Schemas do not carry the list. None. To narrow a deployment's URL hosts, pass `urlHosts`, and compile the browser's validator with the same list. | §5, §7.7, §10 | 1–64 entries of at most 253 characters. One extra pass over the authority per value. `urlHosts`: at most 64 entries; one more cache-key part per compile. |
| LF-22 | A `confirm` action can dispatch unconfirmed. | | | |
| LF-23 | Intents have no identity or idempotency key. | | | |
| LF-24 | `authorize` and `dispatch` receive no context. | | | |
| LF-26 | Authoring runs drafts with host permissions by default. | | | |
| LF-28 | `Served` cannot be persisted. | | | |
| LF-30 | Store reads are serial and a page has no batch. | | | |
| LF-33 | `Store` does not fit multi-tenant database hosts. | | | |
| LF-35 | A patched tree is validated in full. | | | |
| LF-36 | The streaming loop rebuilds the tree on every chunk. | | | |
| LF-39 | Hydration draws every node twice. | | | |
| LF-41 | Benchmarks are not at adopter scale. | | | |
| LF-42 | A second emit from one revision is dropped. | | | |
| LF-43 | Carriers cannot hold arrays, selection sets or larger events. | | | |
| LF-45 | The layout vocabulary has gaps. | | | |
| LF-48 | There is no navigation intent or URL-bound state. | | | |
| LF-50 | Overlay behaviour is missing from `/surface`. | | | |
| LF-51 | Recipes lack expressiveness and icon sets are undeclared. | | | |
| LF-62 | There is no client transport helper. | | | |
| LF-63 | An adopter with stored documents has no stability rule. | The [stored-document rule](compatibility.md#stored-documents): a `/1` document valid under 0.5.0 stays valid under every later release of that format version. CI replays every release corpus from `v0.2.3` with `scripts/release/corpus-replay.ts`. Each exception names a register break. `liveframe check <dir> [--catalog <file> --capabilities <file>]` validates an app's own stored documents and names the migration heading of a registered break for each failure. `liveframe migrate <dir> --to <version> [--write]` applies registered record migrations, and `recordMigrations` on `/store` exposes them to database stores. [Criteria for 1.0](compatibility.md#criteria-for-10). | §13 rule 5, §13 CLI | Proves released corpus cases only. An older release reading a newer document fails closed. `liveframe check` reads and verifies only: it never writes or runs widget code. |
| LF-64 | An app cannot test its intent boundary. | | | |

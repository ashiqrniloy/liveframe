# Compatibility

What a version bump of `@arnilo/liveframe` may change. The policy is [decision R15](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md); the formats themselves are normative in the [spec](spec.md).

## How 0.2.x stays compatible

`scripts/release/api/0.2.1.json` freezes the 0.2.1 public surface: every exported declaration of every typed subpath, plus a SHA-256 of each file under `schemas/`, `conformance/corpus/`, `conformance/hash/` and `conformance/patch/`. During 0.2.2, `src/__tests__/api-stability.test.ts` compared the built package against it on every `bun run check`. Each addition or widening needed an entry in `scripts/release/api/register-0.2.2.json` (`subpath`, `name`, `change`, `reason`, `hostAction`, `task`). The test rejected removed exports, unregistered declaration or schema changes, stale register entries, changed existing corpus or vector files, and shipped `deferred` entries.

0.2.3 also compared against `scripts/release/api/0.2.2.json`. Its stricter release rule allowed no declaration, schema, corpus or vector changes: `scripts/release/api/register-0.2.3.json` is `[]`.

## The 0.3.0 gate

The [approved scope](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-05-0238-release-0-3-0-scope.md) permitted documented breaks in this minor release. The 0.3.0 release gate used `scripts/release/api/0.2.3.json`, generated from `v0.2.3`, as its checkout baseline. The earlier baselines and registers remain as release history.

Every declaration or schema change needs an entry in `scripts/release/api/register-0.3.0.json`. Additions use `added`, compatible changes use `widened`, and breaks use `removed` or `changed` with a non-empty `migration` naming an exact heading in [the migration guide](migration-0.3.md). A removed target must disappear; a changed target must differ. Stale entries and shipped deferrals fail the gate. Existing corpus, hash and patch files may change only with a documented break entry naming the full file path under `./conformance/corpus/*`, `./conformance/hash/*` or `./conformance/patch/*`. Each break also needs its spec update, CHANGELOG line and adopter checklist in the same task. Behaviour-only changes need regression evidence as well: declaration comparison cannot detect them.

## The 0.5.0 gate

The [approved scope](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-2209-release-0-5-0-scope.md) allows documented breaks to the authoring runner default, the host contracts (intent origin, `Served`, `Store`) and the renderer (`ElementStream.push()`, the portal declaration, overlay responsive values, emit ordering). It allows no break to a stored document. The 0.5.0 gate compared the checkout against the four `scripts/release/api/0.4.1*.json` baselines, generated from `v0.4.1`, through `register-0.5.0.json`, `register-0.5.0-starter.json`, `register-0.5.0-runner-quickjs.json` and `register-0.5.0-a2ui.json`. The entry rules are those of the 0.3.0 gate. A break's `migration` names an exact heading in [the 0.5 migration guide](migration-0.5.md), and its host action appears in the [adopter notes](adopters-0.5.md). The four `scripts/release/api/0.5.0*.json` baselines, generated from the `v0.5.0-rc.1` checkout, now hold the gate: the checkout compares against them through the `register-0.6.0*.json` registers, which accept only `added` and `widened` entries. The earlier baselines and registers remain as release history, and the test checks the 0.4.1 to 0.5.0 transition between baselines.

## The 0.6.0 gate

0.6.0 is additive. The 0.6.0 gate compared the checkout against the four `scripts/release/api/0.5.0*.json` baselines through `register-0.6.0.json`, `register-0.6.0-starter.json`, `register-0.6.0-runner-quickjs.json` and `register-0.6.0-a2ui.json`, which hold only `added` and `widened` entries. Each entry's host action appears in the [adopter notes](adopters-0.6.md). Two repairs change behaviour without changing a declaration, so they have no register entry: they are listed under [0.6.0](#060) and in the [migration guide](migration-0.6.md) ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-27-0106-release-0-6-0-gates.md)). The four `scripts/release/api/0.6.0*.json` baselines, generated from the `v0.6.0-rc.1` checkout, now hold the gate: the checkout compares against them through the `register-0.6.1*.json` registers, which accept only `added` and `widened` entries. The earlier baselines and registers remain as release history, and the test checks the 0.5.0 to 0.6.0 transition between baselines.

## Stored documents

An app that stores Liveframe documents can plan on one rule. **A `/1` document that is valid under 0.5.0 stays valid, with the same meaning, under every later release that reads that format version.** The rule starts with 0.5.0, the release that first states it ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-2209-release-0-5-0-scope.md)). It cannot start earlier: 0.3.0 broke stored documents on purpose (see [0.3.0](#030)).

The rule covers every format an app stores: catalogs, capabilities, themes, design systems, manifests, packages, templates, placements, style records, widget state, UI trees and tree patches. A document checked against other documents, such as a manifest against its catalog, stays valid against those same documents.

The rule does not cover the other direction. An older release reading a document written for a newer one, for example one that uses an optional field the older release does not know, rejects it with a typed error. Validation fails closed.

A later release may break a stored format only through a register `changed` or `removed` entry that names a `liveframe migrate` step with a test. The step rewrites the stored records, so documents valid before the upgrade are valid after it.

**The replay.** `scripts/release/corpus-replay.ts` proves the rule for the conformance corpus. It reads `conformance/corpus/` from each release tag starting at `v0.2.3` (`git archive`), and runs every case that release expected valid through the current validators. A case that is now invalid fails the replay unless `scripts/release/corpus-replay.exceptions.json` lists its tag and case file with the register break entry that allowed it. An exception that names no `changed` or `removed` entry with that migration heading fails the replay, and so does an exception for a case that is still valid. Cases a release expected invalid are not replayed, because a later release may accept what an earlier one rejected. Release candidates are not replayed. CI runs the replay after `bun run check:static`, and the publish job runs it before it publishes.

**Checking your own documents.** `liveframe check <dir> --catalog <file> --capabilities <file>` runs the same validators over a directory an app stored, such as a `fileStore`, before an upgrade. A failure names the file, the pointer and, when a register entry's `documents` list matches the error's format, kind and pointer, the migration-guide heading that fixes it ([packages](packages.md#upgrading-the-catalog)). A host that builds its catalog in code [writes it to a file](packages.md#upgrading-the-catalog) first. A failure with no heading is not an upgrade break: the document is wrong as stored, and the pointer says where. No 0.5.0 break reaches a stored document, so 0.5.0 names no heading.

The exception list is empty. The 0.3.0 breaks changed the expectations of already-invalid corpus cases and added new rejection cases, but no case that `v0.2.3` expected valid became invalid. The replay therefore proves only what the released corpora contain. It does not prove anything about documents that no corpus case represents.

**Rewriting stored records.** `liveframe migrate <dir> --to <version> [--catalog <file> --capabilities <file>] [--write]` applies the record migrations registered up to `<version>` to a directory of stored documents. Without `--write` it prints the plan and exits 1 when there is work. With `--write` it validates every rewritten document before writing anything, writes each file through a temporary file renamed into place, and then runs `liveframe check`. Each file is replaced atomically, but the directory is not: a crash part-way through the renames can leave some files migrated and others not. A migration returns nothing for a document it has already rewritten, so running `--write` again finishes the job. A package is never rewritten, because its hash covers its content: a break that reaches a package is reported with its migration heading, and the author repacks it. The migrations are pure functions exported as `recordMigrations` from `@arnilo/liveframe/store`, so a host that stores records in a database applies the same rewrites. The registry is empty, and the command prints "nothing to migrate".

## Criteria for 1.0

The 0.x rule that a minor may break the public API ends at 1.0. 1.0 ships when all of these hold ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-2209-release-0-5-0-scope.md)):

- two consecutive minor releases with no break to a stored format;
- the corpus replay green across both of them;
- both reference adopters rendering a production surface through Liveframe;
- a clean quiet-host benchmark pass, which since 0.5.0 means one clean pass of every `bun run bench` stage under the [benchmark gate rule](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md), recorded on a GitHub-hosted runner ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-04-0150-recorded-benchmark-run-on-a-github-hosted-runner.md)).

## Versions

- **Patch (`0.x.y`)** never breaks the public API, the formats or the on-disk `fileStore` layout. Bug fixes, documentation, additive exports, error kinds, corpus cases, hash vectors and new optional format versions can ship here, as can widening a peer range (only with the proof the [release task](https://github.com/ashiqrniloy/liveframe/blob/main/plans/013-Phase-6-Part-B-Packaging-Demo-And-Release.md) describes). Existing format meanings, corpus expectations and hash vectors remain fixed under the rules below.
- **Minor (`0.x`)** may break the public API. Every breaking change in `0.x` comes at a minor version, with a deprecation in an earlier release where that is feasible.
- **`1.0.0`** changes the rule above: from then on a breaking change needs a major version.

## 0.6.0

0.6.0 was released on 2026-12-28 from protected CI.

**The release holds plans 058–060:** a catalog can say how each part of a primitive is built, and a client without a browser can draw from it ([adopter notes](adopters-0.6.md)). No declaration is changed or removed.

**Additions.** `Catalog` and `catalog.json` gain the optional `structure` table, `NodeContext` gains `recipe`, and `structureCss`, `resolveDesign`, `nativeRendererSuite` and their types are new. There is one new subpath, `@arnilo/liveframe/surface.bundle.js`. A 0.5.0 validator refuses a catalog that has the table, so update every validator before you install one; the starter's catalogs have it.

**Two repairs change behaviour.** Plain style props reach an implementation as longhands, so code that reads `style.padding` finds nothing there. The QuickJS runner's `memoryBytes` is a hard maximum on a runtime's whole memory, and its default is 64 MiB instead of 32. The [migration guide](migration-0.6.md#action-needed) says who must act.

**No stored document breaks.** The corpus replay passes from `v0.2.3` through `v0.5.0` with an empty exception list. A directory that the published 0.5.0 packages wrote is kept as a fixture, with every record type a `fileStore` holds and a served record. `liveframe check` passes on every file, the store reads each record back unchanged, the pin, the binding and the override still resolve, and `liveframe migrate --to 0.6.0` prints "nothing to migrate" (`src/__tests__/stored-documents.test.ts`; regenerate the fixture with `bun scripts/release/fixtures/stored-documents.ts --version 0.5.0`).

**Four packages, one version.** The core, `@arnilo/liveframe-runner-quickjs`, `@arnilo/liveframe-starter` and `@arnilo/liveframe-a2ui` release together at 0.6.0. The companions peer on `~0.6.0`, with `~0.6.0-0` for a release candidate, so upgrade them with the core.

**The 0.6.x promise.** Patches preserve the public API, the formats, the `fileStore` layout, existing corpus expectations, hash and patch vectors, and published schema meanings. Once 0.6.0 is out, patches compare against its baselines through `register-0.6.1*.json` registers, which accept only `added` and `widened` entries.

## 0.5.0

0.5.0 was released on 2026-12-22 from protected CI.

**The release holds plans 043–057.** The owner held 0.5.0 before its candidate was published. The work first planned as 0.6.0 now ships in it: throughput, resource handles, interaction, layouts as widgets, the template language and agent customization, plus the 2026-12-04 performance audit ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md)). Those plans may break the same groups of contracts listed below, each with its own migration heading, and still break no stored document.

**Breaks, each with a heading in the [migration guide](migration-0.5.md#breaking-changes).** `liveframe mcp` refuses to start without `runner` or `trustDrafts: true`, and capture reaches only the preview page's origin unless hosts are listed. The host contracts change: the intent origin carries `intentId` and `confirmed`, the host refuses an unconfirmed confirm-required action and a second run of a pending one, `renderPlacement` resolves a `Rendered` whose skipped form carries no patch, and `Store.listPlacements` returns a page. The renderer changes: `ElementStream.push()` reports a change and `take()` builds the tree, an implementation declares portal use, the renderer suites need a queue fixture, a surface without `confirm` sends no confirm-required action, and two behaviour-only breaks carry regression tests (emits are sent one at a time, and overlay responsive values follow the surface instead of the viewport). A runner that renders templates passes a template package's pinned libraries to `renderTemplatePackage`, and the runner suite gains template probes for it.

**No stored document breaks.** Every 0.4.1 document stays valid with the same meaning, and the [stored-document rule](#stored-documents) starts here. The additions are optional fields on catalogs, manifests, design systems, placements (`widget.hash`, `order`, `hidden`, `bind`, `revision`) and URL rules (`hosts`), the new stored format `liveframe-served/1`, and the `starter.ui@2` catalog beside `starter.ui@1`, which keeps every prop type it had and gains only optional props. A 0.4.x validator rejects a document that uses one of them. The full list of added and widened declarations is in the [changelog](../CHANGELOG.md).

**The proof.** Every stored format of 0.4.1 is untouched in meaning, and 0.5.0 needs no `liveframe migrate` step. The corpus replay passes from `v0.2.3` through `v0.4.1` with an empty exception list. A directory that the published 0.4.1 packages wrote is kept as a fixture: the getting-started guide's widget documents, and a `fileStore` holding its package, a placement, two states, a theme and a design system record. Under 0.5.0, `liveframe check` with that catalog and those capabilities passes on every file. The 0.5.0 `fileStore` reads each record back unchanged, and `liveframe migrate --to 0.5.0` prints "nothing to migrate" (`src/__tests__/stored-documents.test.ts`; regenerate the fixture with `bun scripts/release/fixtures/stored-documents.ts --version 0.4.1`).

**Four packages, one version.** The core, `@arnilo/liveframe-runner-quickjs`, `@arnilo/liveframe-starter` and `@arnilo/liveframe-a2ui` release together at 0.5.0. The companions peer on `~0.5.0`, with `~0.5.0-0` for the release candidate, so upgrade them with the core. The A2UI package changes no declaration; the runner widens `QuickJsRunner` (`renderMany`) and `QuickJsRunnerOptions` (`concurrency`).

**The 0.5.x promise.** Patches preserve the public API, the formats, the `fileStore` layout, existing corpus expectations, hash and patch vectors, and published schema meanings. The release establishes the four `scripts/release/api/0.5.0*.json` baselines. No 0.5.x patch was released: 0.6.0 compares against these baselines through the `register-0.6.0*.json` registers, which hold only `added` and `widened` entries.

## 0.4.1

A host upgrading from 0.4.0 changes no code. It upgrades the core with any companion package. Exports keep their declarations except for optional additions, and format meanings, published schemas, existing corpus expectations, hash and patch vectors, and the on-disk store layout stay the same. `scripts/release/api/register-0.4.1.json` holds only `added` and `widened` entries: optional `limits.nodes` on `validateTemplate`, `pack` and `VerifyOptions`, an optional `debug` opt-in on `RenderOptions`, `RenderModuleOptions`, `RunnerOptions` and `HostWiring.runOptions`, and eight new template corpus files. Valid trees, CSS, hashes, patches and intents keep their bytes. The companion packages peer on `~0.4.1`, with `~0.4.1-0` for the release candidates, so a companion upgraded to 0.4.1 needs core 0.4.1 with it: the QuickJS runner reads a limit from the diagnostic that core 0.4.1's runner kit returns. Upgrade the companions with the core too. Their 0.4.0 range `~0.4.0` admits core 0.4.1, but a 0.4.0 QuickJS runner on core 0.4.1 reports memory and stack limits as `render-failed` instead of `limit-exceeded`, and the LF-21 runner fix and the LF-25 converter bounds ship only in the 0.4.1 companions ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md)).

Inputs that already broke the contract now give a different outcome. Each was accepted or leaked before and is refused or redacted now:

- **Template budgets (LF-18).** A template whose expansion passes `limits.nodes` stops with `limit-exceeded` at the first element or fragment over the limit, and one whose data-free expansion already passes it is refused at install, `pack` and verification. Every emitted element, fragment and entered `$use` now spends a step, and string and array operators spend steps by the units and entries they read or write, so a template that ran out of steps only in 0.4.1 stops with `limit-exceeded`. A real widget spends more steps than before (the 680-node agent-home template's first selection rose from 5,403 to 6,964 steps). A host that lowered `limits.steps` close to a widget's need should render its scenarios again before upgrading.
- **Thrown widget text (LF-21).** A widget that throws something other than a `LiveframeFailure` reaches host errors and `HostEvent`s as the fixed message `Widget threw <name>`, with an allowlisted error name. The thrown text is returned in `LiveframeError.debug` only to a caller that sets `debug`.
- **A2UI conversion (LF-25).** A document that writes a sparse array index, allocates more data-model values than the budget, uses a data pointer deeper than 128 segments or formats oversized text returns `limit-exceeded`. Any other unexpected error is a typed failure with fixed text.
- **Inline drafts (LF-26).** An inline `pack_draft` or `authoring.packDraft()` draft over 64 source files, 1 MiB of source or 1 MiB of document JSON is refused with `limit-exceeded` before anything is transpiled.
- **Six hardening cases (LF-27).**
  - A source value with a lone surrogate fails that source (a `failed` outcome where the source declares one) instead of the render.
  - A string over its length bound is refused without running its `pattern`.
  - Element JSON and templates refuse `__proto__`, `constructor` and `prototype` as names in `props`, `style` and `events`.
  - A refused intent leaves the recorded action status for its key in place and skips the render.
  - `liveframe mcp` refuses a draft-directory file that is hard-linked or swapped for a symlink after its containment check.
  - Capture failures carry fixed messages, never a host path, URL or Playwright text.

`compileValidator` keeps 64 catalog and capabilities pairs instead of eight (LF-34); a hit still requires the same document content. The streaming guide's loop now sends at most one update per frame (LF-36); `streamElements` itself is unchanged. See the [adopter notes](adopters-0.4.md#041--security-hardening) and the [security checklist](security-checklist.md).

## 0.4.0

**Additions.** Optional interaction fields extend the existing format ids with compound local writes, `fromLocal`, bounded scalar array carries and a tree focus mark. `shown` supports local empty states, `Store.putStateIf` supports conditional state writes, and sources can opt in to `pending`. The release adds recipe motion, starter scroll windowing, `/dom` and `/conformance/dom`, local bindings for element JSON, the catalog digest, the A2UI snapshot converter and ten starter kinds. Older validators reject documents that use the new fields. See the [adopter notes](adopters-0.4.md).

**Action needed for custom starter design systems.** Add `size.row`, a `scroll` focus recipe and recipes for the ten new kinds before installing the 0.4.0 starter catalog. Code that branches on malformed element JSON errors should use the updated kinds. See the [migration guide](migration-0.4.md).

**Four packages, one version.** The core (`@arnilo/liveframe`), `@arnilo/liveframe-runner-quickjs`, `@arnilo/liveframe-starter` and `@arnilo/liveframe-a2ui` release in lockstep. The companions of 0.4.0 peer on `~0.4.0`, with `~0.4.0-0` for its release candidate. From 0.4.1, a companion peers on its own patch: `~0.4.1`, with `~0.4.1-0` for a candidate.

**The 0.4.x promise.** Patches preserve the public API, formats, `fileStore` layout, existing corpus expectations, hash vectors and published schema meanings. The release establishes the four `scripts/release/api/0.4.0*.json` baselines. Patches compare against those baselines through the `register-0.4.1*.json` registers, which accept only additions and compatible widenings.

## 0.3.0

0.3.0 is the break window that 0.2.x deferred to, under the [approved scope](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-05-0238-release-0-3-0-scope.md) ("make 0.3.0 include everything that has been already planned"). Every break is registered against the 0.2.3 baseline and has a heading in the [migration guide](migration-0.3.md) with a before, an after, a sample that CI parses and resolves against the checkout, and an adopter checklist. The [adopter notes](adopters-0.3.md) map each adopter request and weakness to the API that closes it and its limit.

**What breaks.** Eight entries, all listed in [Breaking changes](migration-0.3.md#breaking-changes): foreign-realm documents are rejected by every validator; packages are deeply frozen; `render()` no longer freezes caller inputs; dimension props reject `fr`; `WidgetProps` gains `actions` and `renderKey` hashes it (every key differs from 0.2); `<Surface>` keeps focus by default; `semantics` enums and recipe states follow the vocabulary; a tree for another catalog is `catalog-mismatch`. Nothing is removed from the API.

**What is additive.** Optional fields under the existing `/1` format ids (a 0.2.x validator rejects them fail-closed): node references, extension properties, variant axes, app states and semantics, `url` strings, `local`, `when`, `bind`, `setLocal`, `migrateState`, `exports` and `dependencies`. One new format, `liveframe-template/1` (and `liveframe-package/1` with `template` in place of `code`). New subpaths: `/template`, `/surface`, `/host`. Hashes of existing code packages, existing corpus expectations and existing hash vectors do not change, except `renderKey`, whose vectors the register names.

**Three packages, one version.** 0.3.0 released `@arnilo/liveframe`, `@arnilo/liveframe-runner-quickjs` and `@arnilo/liveframe-starter` in lockstep. The two companions peer on `~0.3.0` (the candidate used `~0.3.0-0`). The starter's catalog, themes and design-system ids follow the catalog rules. Removing a kind or changing a prop type requires a catalog major such as `starter.ui@2`.

**The 0.3.x promise.** A patch preserves the public API, formats, `fileStore` layout, existing corpus expectations, hash vectors and published schema meanings. The unpublished 0.3.1 work folded into 0.4.0. Its additive entries remain in `scripts/release/api/register-0.3.1.json`, layered under the 0.4.0 register against the 0.3.0 baseline during release preparation. The 0.3.0 baselines and registers remain release history.

**Bun is the only supported runtime.** Backend subpaths and both companion packages declare `engines.bun >= 1.4.2`; no Node runtime is supported, and the archive gate's Node probe remains a portability probe only. The host-API-free subpaths keep the non-ECMAScript globals listed in the [README](../README.md#install), and `/validator.bundle.js` and `/runner-kit.bundle.js` need none. `quickjsRunner()` needs Bun to start its child process and has been measured on Linux only.

**Behaviour limits to know.** The reference runners are still not isolation boundaries (use `quickjsRunner()` or `templateRunner()` for authors you do not trust). `renderKey` is deterministic across runtimes only for widgets that do not call `Intl` ([localisation](localisation.md)). The host pipeline is stateless: serialise calls per placement and scope.

## 0.2.3

A host upgrading from 0.2.2 changes nothing: exports, declarations, format meanings, published schemas, corpus expectations, hash and patch vectors, and the on-disk store layout stay the same. The [scope decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-03-1132-release-0-2-3-scope.md) requires an empty API register. Valid trees, CSS, hashes, patches and intents retain their bytes; performance and internal organization improve.

Inputs that already violated the contract change outcome:

- Invalid custom-runner trees, including cyclic trees, return typed validation errors from preview and authoring rather than being stored or reported as successful. Both use the default validation limits (5,000 nodes, depth 64, 1 MiB); a custom runner's higher limits do not raise the session's limits.
- Top-level `await using`, including inside top-level blocks and loop headers, is rejected with `invalid-document` by package module checking. Async functions may still use it.
- Reassigning a verified package's `hash`, `format`, `code`, `manifest` or `scenarios` causes the reference runners to verify it again. Nested mutation in `manifest` or `scenarios` remains undetected; keep packages immutable.
- Malformed worker results, including empty or malformed error lists, become `render-failed` and recycle the worker.
- Corrupt placement listings reject with an `invalid-document` `LiveframeFailure` instead of returning malformed records or throwing a sorting `TypeError`. Loading one placement still does not list its siblings.

Failed module links no longer occupy the reference loader's module cache. MCP draft-directory failures now name only relative paths, retaining their error kinds and pointers. `sucrase` is bundled rather than installed as a runtime dependency; declare it directly if your app imported the transitive dependency. Fractions on dimension props remain accepted but are deprecated for 0.3.0. See the [adopter notes](adopters-0.2.md#023--review-fixes-and-simplification) and migrations below.

## 0.2.2

The [0.2.2 scope and API stability decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-01-1747-release-0-2-2-scope-and-api-stability.md) delivers performance optimizations and host accessibility enhancements as purely additive changes under the opt-in and no-break rules.

Performance improvements include whole-tree node reuse in `<Surface>` (memoizing unchanged subtrees to close the gap between whole-tree and patch arrival costs without wire changes), compiled-validator caching in `compileValidator` (reusing immutable catalog and capability closures across renders with identical identity semantics), pure request-time evaluation of manifest data sources via `bindSources()`, and stable re-run caching via `renderKey()`.

Accessibility additions include:
- `auditContrast` and `ContrastFinding`: a recipe-derived install-time contrast audit resolving every `(kind, variant, slot, state)` pair against WCAG 2.2 thresholds, with opt-in gating in `designSystemSuite({ contrast: true })`.
- Focus continuity: `<Surface focusContinuity>` preserves keyboard focus within the surface across updates, restoring focus to the nearest connected sibling or wrapper.
- Recipe states: four new state names (`current`, `mixed`, `pending`, `readonly`) inserted into `states`, the recipe key pattern, and design-system validation/projection, plus promise-returning `emit()` and widened `SurfaceProps.onIntent` allowing primitives to indicate busy state while asynchronous host operations complete.
- Accessibility capture axes: `capture()` gains optional `media` (`textScale`, `forcedColors`, `reducedMotion`), implemented via `CaptureSession.emulate?(media)` and surfaced through CLI flags and MCP tool parameters.

Per-request details and limitations: [`docs/adopters-0.2.md`](adopters-0.2.md#022--performance-and-accessibility-additions).

## 0.2.1

The [0.2.1 scope decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-10-30-1914-release-0-2-1-scope-and-patch-content.md) adds a self-contained validator bundle (`/validator.bundle.js`), public `canonicalJson` and `packageHash` exports from `/pack`, package-integrity corpus cases and package-hash vectors, and resolvable `package.json` and conformance data paths (CL-10, CL-11, CL-13). Package corpus cases run through `verifyPackage`, including integrity verification and the SDK-only import rule, with `hash-mismatch` and `forbidden-import` cases. The release also includes the runtime and realm-message fixes, release-tag maintenance, the `deferOffscreen` style prop and WebKit switching-budget proof, and the post-0.2.0 documentation corrections (CL-10, CL-12, CL-14, CL-16).

CL-15's optional `liveframe/tree-patch/1` format, `validateTreePatch`, `diffTrees` and `applyPatch` functions, schema, corpus cases and vectors ship in 0.2.1 under the [approved patch design](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-10-30-1928-tree-patch-format.md). Whole trees keep working unchanged. A patched tree is validated whole before the renderer reads it, preserving law 2, and `checkOffered` remains the host's dispatch check against the served tree.

The [authoring MCP surface decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-10-31-2057-authoring-mcp-server-0-2-1-surface.md) ships eight tools in 0.2.1: an offered `setState`-only `set_state` tool (and matching `/authoring` `setState()`), advertised `outcomes`, all three generated modules from `generated_types({ module? })`, CLI draft directories under an opt-in `draftRoot`, behaviour annotations, and self-contained `outputSchema`s with `structuredContent` alongside existing text. Capture gains optional structural `layout` records and a matching `--layout` flag, plus `maxCaptureCells` (default 12, maximum 48). An optional `preserveState` session render flag lets host snapshots preserve the state set by the tool. These additions preserve 0.2.0 text results and existing defaults. The one deliberate error-behaviour fix is a missing inline `pack_draft` key: it returns a typed `LiveframeError[]` instead of the MCP SDK's validation string. Non-object protocol arguments still fail before the handler. Per-request details and limitations: [`docs/adopters-0.2.md`](adopters-0.2.md#021--clay-review-and-authoring-additions).

## 0.2.0

0.2.0 covers all Synapta LF-01–LF-17 and Clay CL-01–CL-09 requests and the backlog items they raise. The [scope decision and breaking-change register](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-10-27-2028-release-0-2-0-scope-and-breaking-changes.md) records the owner's approval, plan map and rationale for proceeding without an intervening 0.1.x deprecation release.

The migrations it carries are:

- **Store:** replace `putState(placementId, state)` / `getState(placementId)` with `putState(placementId, scope, state)` / `getState(placementId, scope)`. Use `""` for shared state or an opaque host-selected scope for isolated state; pass `{ scope }` to `loadPlacement`. Update custom stores and run the scope-isolation conformance case. Unsupported scopes must fail closed, never silently share state. Placement deletion removes every scope.
- **Preview:** supply `resultScenario` alongside each `result`, naming the scenario actually rendered. Inference from the URL is removed because it can label a tree as the wrong scenario. The optional controlled `selection`/`onSelect` mode and per-preview `urlKey` support hosts that own navigation or mount multiple previews.
- **Capture:** use `capture` from `@arnilo/liveframe/preview/capture` with an injected backend and consume its returned `{ index, files }`. This reopens the CLI-only decision D3; 0.1.0 has no supported capture function export to deprecate. Existing CLI and MCP capture behavior is retained.

0.1.0 shipped before it. The Store break avoids an unsafe unscoped fallback, and the Preview break removes incorrect scenario inference; the scope decision explains why each proceeds at this minor boundary. A further break and its migration join the register and this section in the release that carries them. The additions preserve the existing `/1` document meanings.

Step-by-step migration, with the before and after of each break and an executable sample: [`docs/migration-0.2.md`](migration-0.2.md). Per-request shipped API and limitations: [`docs/adopters-0.2.md`](adopters-0.2.md).

0.2.0 reads a 0.1.0 `fileStore` directory without export/import: `states/<id>.json` remains shared scope `""`, and non-empty scopes use `states/<id>/<scope>.json` with safe filename encoding. This does not promise that 0.1.0 can read new scoped state.

Scope is required
on both state methods and must be a string of at most 128 Unicode code points;
invalid scopes reject with `invalid-document` at `/scope`. The optional fourth
argument to `loadPlacement` accepts `{ scope, state }`; supplying state skips the
state read. Hosts without stored state can use `verifyPlacementInputs` after
verifying the package. Explicit state follows the same reset rules as stored
state. The committed 0.1.0 directory is regenerated with
`bun scripts/fixtures/store-0.1.0.ts` using the `v0.1.0` code. No files are
rewritten during upgrade. A rollback to 0.1.0 retains shared state but cannot
access named scopes; stop scoped writes before rolling back.

## Spec history relocated for the normative layout

The spec restructure preserves the current contracts. These historical comparisons and proof results explain how they arose.

- §6.4 history: A system that declares no `pending` recipe projects exactly the CSS it did in 0.2.1.
- §7.4 history: The layout is part of the 0.1.x compatibility promise. `fileStore` reads and writes shared state at `states/<encoded-id>.json`, including directories written by 0.1.0.
- §11 history: When the host's `onIntent` returns a promise, `emit` returns a `Promise<void>` that settles when the host's promise does (or, through `confirm`, after approval and the host call), so an implementation can set `aria-busy` until the host finishes; otherwise it returns `undefined`, as in 0.2.1.
- §15 release status: None. 0.1.0 ships under the MIT license (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`, R1).
- §9 history: LF-17 measured a realistic streaming surface beyond the compression and arrival budgets; optional patches follow the approved design in `decision-logs/2026-10-30-1928-tree-patch-format.md`.
- §6.3: dimension fractions remain deprecated; 0.3.0 rejects them.
- §5 proof history: The Phase 0 proof (§12, `proof/REPORT.md`) built four real UIs from the first 23 candidates without adding a product-shaped primitive. It also showed which generic capabilities were missing.
- §12 proof context: The blocker this resolves is recorded in `synapta-core`: `plans/200.4-SdkComponentsRendererAndQueue.md`, task T4b.
- §10 proof-era observation and requirement: In the Phase 0 proof, validation is more than half of a render's cost, and building the tree checks the same props a second time. Build and validate become one pass (`docs/model.md`, "Performance"; `decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md`). The library's build and validation now share one pass.

Drafted 2026-10-21 from two working implementations of the same idea:

- **Synapta**, a multi-tenant web platform: TSX widgets on an SDK, with three interaction tiers.
- **Clay**, a desktop editor on Tauri: server-driven UI with design-system recipes.

This library takes Synapta's authoring and interaction model and Clay's styling model, and combines them.

**Outcome (2026-10-22): go.** See `proof/REPORT.md` and `decision-logs/2026-10-22-1519-phase-0-go.md`.

The first pass was a conditional go: all four UIs were built from the candidates and composed TSX, with no product-shaped primitive and no raw styling, all three tiers worked, and the switch needed no widget change, but the agent-home queue differed from the approved artifact by 36–50% of pixels because generic capabilities were missing. Plan 002 added them to §5 and §6.3–§6.4 and re-proved the comparison:

- **pixel mismatch 0.72% / 0.75% / 0.97%** at 1440 / 1024 / 390 px, against the ≤ 1% bar, at region sizes equal to the artifact's, with no diagnostics;
- every remaining difference listed and approved: ten DOM causes (each a markup choice of an existing primitive) and 32 style values (27 anchor correspondence, 3 recorded switch-budget choices, 2 not expressible with no visual effect), in `proof/PARITY.md`;
- the artifact's two font faces snapshotted with licences and SHA-256, so typography is compared with the real faces.

The one budget that does not hold is render cost: the artifact-faithful tree is 679 nodes at 50 rows (13.6 per row), and the proof's render path costs 8.5 µs per node, so its 50-row selection rerenders in 5.75 ms against a 2 ms bench. The owner accepted this as a rendering-path cost rather than a model finding, and made it Phase 1's exit criterion: **the real renderer and validator must stay at or below 3 µs per node** on the same benches (2 ms at 680 nodes), and the design-system switch at or below 16.67 ms, measured as span A (§6.4).

Phase 0 is done and Phase 1 may freeze the §5–§8 formats.

## Formats

- A format's meaning never changes within its `/N` version. `liveframe/manifest/1`, `liveframe-catalog/1` and the rest keep their fields, their required keys and their validation rules for as long as they are `/1`.
- A new format version is a new `$id` (`urn:liveframe:<format>:N`), never a moved one, and the published JSON Schema for the old version keeps describing the old version. The library may read old versions for a while, but nothing silently reinterprets a document.
- A conformance corpus case's expected `(kind, pointer)` set changes only with a format version. Adding a case is additive; changing an existing case's expectation is a format-version change, not a patch, because ports rely on the corpus as executable data.
- A hash vector's expected `canonical` text or `sha256` changes only with a format version. Adding a vector is additive; changing an existing one is a format-version change, not a patch, because ports rely on the vectors as executable data.

## Deferred in 0.2.3, delivered in 0.3.0

0.2.3 announced these contracts as future work. They are all delivered in 0.3.0; each entry links to its final contract and migration. The review-fix deferrals follow the approved 0.2.3 scope decision.

- **Package and render-input immutability (R4, R5).** Implemented for 0.3.0; see [frozen packages](migration-0.3.md#packages-are-deeply-frozen) and [render input ownership](migration-0.3.md#render-inputs-keep-caller-ownership).
- **Verified-package cache option for `loadPlacement` (R15).** Implemented for 0.3.0 as `verifiedPackages({ max? })` and `{ verified }`; see [adopter notes](migration-0.3.md#optional-verified-package-cache) and [loading](packages.md#loading-and-state-resets). In 0.3.0 stored content was freshly hashed on every load; from 0.4.0 a cache hit confirms `sameJson` equality against the cached frozen package without re-hashing or shape-checking (any difference misses and runs full verification).
- **Node references (`ref`, `NodeRef`, `catalog.json` `refProps`).** The format, SDK, validator and renderer `domId` integration are implemented for 0.3.0. `ref("hint")` and `$anchor="hint"` author a relation; rendered props carry resolved key-path ids. `NodeRef` is an author-side marker, not a string alias. **Adopter checklist:** regenerate reference-bearing SDK types and element schemas; update catalog validators before using `refProps`. See [node reference authoring](sdk.md#node-references) and [catalog rules](formats.md#definitions-and-catalogs).
- **Extension recipe properties (`vocabulary.extensions`, a recipe's `extensions`).** Implemented for 0.3.0 as optional fields under the existing `/1` format ids, which a 0.2.x validator rejects fail-closed. A catalog or design system without extensions is unchanged and projects byte-identical CSS. **Adopter checklist:** update catalog and design-system validators (and any non-TypeScript port) before installing documents that use extensions; declare, set and read `--lf-p-<name>` as in the [migration guide](migration-0.3.md#extension-recipe-properties) and [extension properties](styling.md#extension-properties).
- **Variant axes (`definition.axes`, `axis:value` recipe keys, `roles` aliases).** Implemented for 0.3.0 as optional fields under the existing `/1` format ids, which a 0.2.x validator rejects fail-closed. A kind without axes keeps its classes and CSS bytes; a kind that adopts an axis changes its slot classes. **Adopter checklist:** update catalog and design-system validators and ports before installing documents that use axes, and search host CSS and tests for `.lf_<kind>_` selectors; see [migration](migration-0.3.md#variant-axes) and [variant axes](styling.md#variant-axes).
- **App-declared states and semantics values (`vocabulary.states`, `vocabulary.semantics`, `ariaRoles`).** Implemented for 0.3.0 as optional fields under the existing `/1` format ids, which a 0.2.x validator rejects fail-closed. A catalog without them is unchanged and projects byte-identical CSS. Two checks tighten for existing documents: a definition's `semantics` enum may hold only library values and declared names, and an undeclared recipe state is `unknown-name` only (the schema's state token is any name). **Adopter checklist:** update catalog and design-system validators and ports before installing documents that use them; declare any extra `semantics` enum values; see [migration](migration-0.3.md#app-declared-states-and-semantics-values) and [app states](styling.md#app-states).
- **Fractions on dimension style props (implemented for 0.3.0).** The six dimension props now reject fractions with `invalid-prop`, including responsive values. Use `grow={2}` with `basis={0}`, or move fractions to the parent's `columns` / `rows`. The [migration checklist](migration-0.3.md#fractions-on-dimension-props-are-rejected) covers widgets, stored trees and generated types. 0.2.3 accepted these inert declarations and deprecated them; grid-track fractions are unchanged.

## Growth

- **A catalog may carry an optional `structure` table.** It is a new optional field under `liveframe-catalog/1`,
  and the format is closed, so a 0.5.0 validator refuses a catalog that has it. A catalog without it validates,
  generates and projects as before. Update every validator that installs the catalog, including ports and runner
  processes, before adding the table ([formats](formats.md#the-structure-table)).

- `stale-patch` is an additive error kind for an optional tree patch whose surface or base revision differs from the supplied tree. Whole-tree transport remains valid.

- `insufficient-contrast` is an additive error kind for a theme that violates a
  vocabulary-declared WCAG contrast minimum, maximum or strict pair ordering.
  Its message identifies the roles and measured ratios; declarations are optional.

- **`states` is a growing vocabulary.** The fixed state list gains names in a minor
  release — 0.2.2 adds `current`, `mixed`, `pending` and `readonly`. A recipe key
  is still `kind.variant.slot.state`; a design system that styles none of the new
  states projects the same CSS. A `Record<(typeof states)[number], …>` map written
  against an older list needs `Partial` or a default branch, as `styleProps` did.
- **`CaptureOptions.media` and `CaptureInput.media` are widened with optional media axes.**
  The `media` object accepts `textScale`, `forcedColors`, and `reducedMotion` arrays; absent
  `media` produces unchanged captures and indexes without coordinates.
- **`SurfaceProps.onIntent` and `ImplementationProps.emit` return types are widened for async handlers.**
  `onIntent` accepts callbacks returning `unknown` (including promises), and `emit` widens from
  `void` to `Promise<void> | undefined` to return the host's settled promise so primitives can track
  pending states while remaining assignable to void callbacks.
- **`designSystemSuite` options are widened with an opt-in `contrast` gate.**
  Hosts pass `contrast: true` or `contrast: { minimums }` to assert recipe-derived contrast; omitting the option runs the unchanged 0.2.1 suite.
- **Error kinds may be added.** `LiveframeError["kind"]` is an open union in practice: a new release can report a new kind for a case that previously produced a different one or none. Switch on the kinds you act on and treat the rest generically; do not fail on an unknown kind.
- **Optional fields may be added** to results and documents, and exports may be added. Removing or renaming an export, a kind or a field is a minor (or, after `1.0.0`, major) change.

## `fileStore` layout

`fileStore(dir)` keeps packages, placements, state and styles as files under the directory it is given, and the layout is stable within `0.1.x` ([spec §7.4](spec.md#74-storage)). A later version may add files or a migration, but it will read an existing directory rather than require an export. 0.5.0 adds `history/<encoded-id>/<revision>.json`, the records `putPlacementIf` replaced; a 0.4.1 directory has no `history/` and loads unchanged, and `liveframe check` validates each history file as a placement. It also adds `overrides/<encoded-id>/<encoded-scope>.json`, one override record each; a directory without `overrides/` loads unchanged, and `liveframe check` validates each file as an override record.

## Deprecation practice

A deprecated export or catalog field is marked (`@deprecated` in its declaration, `deprecated` on a catalog definition) and keeps working for at least one release before removal, which then follows the rule above. Deprecation text names the replacement.

## Release process

From 0.3.0 the repository is a Bun workspace (`packages/*`) that releases its packages in lockstep: `@arnilo/liveframe`, `@arnilo/liveframe-runner-quickjs`, `@arnilo/liveframe-starter` and, from 0.4.0, `@arnilo/liveframe-a2ui` ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md)). They share one version, the companion packages peer on `@arnilo/liveframe` with a `~` range, and all declare `engines.bun >= 1.4.2`; no Node runtime is supported. `bun run release:versions` (CI and the publish job) fails when versions differ, a companion peer range is not `~X.Y.Z` for version `X.Y.Z` (`~X.Y.Z-0` for a prerelease; [decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md)), or a supplied `--tag` does not name the version. The audit, SBOM, archive gate (`bun run release:gate`, every package; `--dir <package>` for one), staging (`bun run release:stage <directory> [package]`) and publish steps below run once per package, the core first; each archive carries its own rules in `scripts/release/packages.ts` (the core's archive holds no WebAssembly and no starter, QuickJS or A2UI files). Before the first CI publish, claim any new package name on npm. For A2UI, the authenticated staged publish created a public `0.0.0-stage` placeholder, which let the owner configure its trusted publisher. Configure each package for this repository's `publish.yml` workflow in the protected `release` environment with **Allow npm publish** and **Allow npm dist-tag**. For the A2UI first publish, the owner set up the publisher within two days of the candidate tag push. See the [0.4.0 candidate record](https://github.com/ashiqrniloy/liveframe/blob/v0.4.0/plans/evidence/040-release-candidate.md#a2ui-name-claim).

A `v*` tag runs `.github/workflows/publish.yml`. It runs the Chromium check, the corpus replay, archive gate, peer floors and demo, asserts the tag equals every package's `version`, builds, and publishes with `npm publish` through npm trusted publishing (OIDC, no stored token), which also attaches provenance. A real publish runs only from a `v*` tag: the job's first step fails a non-dry-run dispatch from a branch, and the job runs in the protected `release` environment (repository settings: required reviewers and a `v*` tag rule; because the job declares the environment, a dry run from a branch is also subject to its rules). CI and the publish job run `bun audit --prod --audit-level=high`, which fails on a high or critical advisory in the runtime closure, and, after the build, `scripts/release/audit-bundled.ts` applies the same threshold to the packages bundled into `dist/pack/sucrase.js` (devDependencies at install time, so the production audit cannot see them). They upload a CycloneDX 1.6 SBOM per package (`bun scripts/release/sbom.ts --out <file> [--dir <package>]`, run after the build) of the runtime closure plus those bundled packages as the `sbom` workflow artifact. The SBOM is not in the npm archive. A version with a prerelease part (`0.1.0-rc.1`) publishes under `next`; any other version publishes under `latest`. A non-prerelease publish also moves `next` to the same version, so `npm i @arnilo/liveframe@next` never installs an older build than `latest`.

Release checklist, in order. Publishing cannot be undone, so the tag is pushed only after the owner's explicit go:

1. `bun run check`, the corpus replay (`bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3`), `bun run release:gate`, `bun scripts/release/peer-floors.ts` and `bun run demo:test` pass on the commit to tag; every `package.json` holds the same version and `CHANGELOG.md` dates its entry.
2. The benchmark record is taken on that commit: dispatch `.github/workflows/bench.yml` (`gh workflow run bench.yml --ref <branch>`, `base` the last release tag) and keep its `bench-record` artifact as the release's record. `cpu` and `count` budgets are fixed limits. A missed `wall` or `ratio` budget fails only when three head runs miss it more often than three runs of the base on the same runner, or, for a budget the base cannot reach, when most head runs miss it ([decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-04-0300-judge-wall-and-ratio-budgets-against-the-last-release.md), [decision](https://github.com/ashiqrniloy/liveframe/blob/main/decision-logs/2026-12-04-0353-judge-budgets-newer-than-the-base-by-the-head-majority.md)). A record that is not a clean pass goes to the owner, and only an owner decision closes the release on it. A later commit may be tagged on the same record when only versions, documents, tests and evidence differ. The agent evaluation (`scripts/agent-eval/run.ts`) is run on the candidate and its success rates are recorded with the release.
3. The owner gives the go in words.
4. Push `v<version>`. The workflow publishes a prerelease under `next` and a release under `latest`, with provenance. A re-run skips a package version the registry already holds, so a release that stopped part-way (for example a package whose trusted publisher is not configured yet) is completed by re-running it: `gh run rerun <run-id>` or delete and re-push the tag.
5. After a release, the workflow runs `npm dist-tag add <package>@<version> next` for each of the four packages. npm trusted publishing permits that command only when the trusted publisher has **Allow npm dist-tag** enabled (npmjs.com, the package's trusted publishers; a one-time owner setting, off by default) and the CLI is npm ≥ 11.21.0 (≥ 12.2.0 on 12.x), so the workflow pins npm 12.2.1 for it. If the step fails, the owner runs the command with npm auth for each affected package.
6. Verify from the registry: `npm view <package> version` and `npm view <package> dist-tags` for each package (`next` is the release or newer), `npm audit signatures --include-attestations`, and `bun scripts/release/archive-gate.ts --dir <package-directory> --package <package>@<version>` for each.

Behavior-only `changed` entries may retain the same declaration when they name an existing regression test in `behavior: { file, test }`. The full check runs that test; entries still require a migration heading. Entries without behavior evidence retain stale-declaration rejection. Schema and vector gates are unchanged.

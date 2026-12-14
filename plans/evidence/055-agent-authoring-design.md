# 055 Agent editing, context, live preview and evaluation design

Design for plan 055 Task 1 (`0.5.0`, 2026-12-14). It answers the four findings of Task 1 and the remaining open points across Tasks 2–12, fixes the operation and MCP tool shapes, error kinds, bounds, security rules and spec text for LF-57, LF-59, LF-60, LF-61 and both scheduled backlog items ("Make the template structured-output schema usable in strict modes" and "Capture overlays that are open inside a preview cell"), and re-checks every `file:line` citation in plan 055 against `e93eb0e` (after plans 049–054).

Rules are numbered per item so Tasks 2–12 can cite them: `A.*` shared surface (`PackageRef`, hooks, `not-offered`), `O.*` open package, `P.*` structural template patch, `D.*` package diff, `R.*` proposal hooks, `G.*` digest index and by-kind slice, `S.*` strict structured-output schema and normaliser, `C.*` element and bound check, `L.*` live-data preview, `V.*` open-overlay capture, `E.*` agent evaluation harness.

Every library change is additive under existing format ids: no stored document (`liveframe-package/1`, `liveframe-manifest/1`, `liveframe-template/1`, `liveframe-placement/1`) changes shape, so every 0.4.1 document remains valid with the same meaning (plan 043's stability rule, amended 2026-12-05). `LiveframeError["kind"]` gains one additive kind (`not-offered`), permitted by spec §10 and `docs/compatibility.md`. Spec §14 rule 2 stands: no operation and no tool installs, places, approves or dispatches. The evaluation harness lives under `scripts/agent-eval/` and is not published.

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Code packages hold only their linked module (`src/formats/package.ts:44`), not `.ts`/`.tsx` sources. How does `open` return TSX sources? | **`loadPackage(ref)` may return `{ package, files?, entry? }`. The library verifies `package` against `ref` (`verifyPackage`, id, version, hash) without running code. For a code package, `files` and `entry` are returned (`sourcesAvailable: true`) only if `pack({ files, entry, manifest, scenarios }, ...)` succeeds with the exact same `hash`. Otherwise `files` and `entry` are omitted and the result says `sourcesAvailable: false`.** | Changing `liveframe-package/1` to bundle sources would alter package hashes and bloat every stored package for an authoring-only need. Returning bundled JS as "source" cannot be re-packed. Re-packing proves integrity without executing widget code (law 4, law 2), and omitting unproved files keeps the verified package usable for rendering and `diff`. |
| 2 | Spec §13 (`docs/spec.md:2196`) and roadmap Phase 8 say the server "has no store, dispatcher or data resolver" and no tool "resolves real data". Restate that wording to allow host-supplied read and proposal hooks, or decline `open`, `propose_*` and/or `resolvePreviewSource`? | **Restate §13 and roadmap Phase 8; keep §14 rule 2.** The server still holds no store, dispatcher, credentials or data resolver of its own, and no tool installs, places, approves or dispatches. Optional host-supplied hooks (`loadPackage`, `resolvePreviewSource`, `proposeInstall`, `proposePlacement`) let the app decide inside each hook what this agent may read and what happens to a proposal; every returned value is untrusted until validated. | Law 4 is preserved: authority stays in the host's functions, never in the library. Keeping `proposeInstall` and `proposePlacement` as thin ID-returning hooks keeps §14 rule 2 intact while letting an agent hand over the exact hash-verified draft it previewed. |
| 3 | When a host omits an optional hook (`loadPackage`, `proposeInstall`, `proposePlacement`, `resolvePreviewSource`), return a typed error from a registered tool or hide the tool from `tools/list`? | **Register every tool unconditionally and add one additive `LiveframeError["kind"]`: `not-offered`.** Both `/authoring` and MCP return `not-offered` when the required hook is absent (`""` for hook-only operations, `/live` for `live: true`, `/a` or `/b` for `diff` with a `PackageRef`). Existing `capture_preview` keeps its 0.4.1 `not-found` for missing `preview()`/`capture`. | Keeps "one surface, two faces" (Rule 3) and a stable `tools/list`. Distinguishes "host does not offer `loadPackage`" (`not-offered`) from "package missing" (`not-found`), and "host does not offer `resolvePreviewSource`" from "unknown scenario" (`not-found`). `render_scenarios` and `capture_preview` are always registered regardless, so `live: true` needs a typed error either way. One shared kind prevents sibling plans from inventing a second name. |
| 4 | Evaluation harness: take provider SDK `devDependencies`, or use built-in `fetch`? And which two model families will the owner run for Tasks 7 and 12? | **Use Bun's built-in `fetch` with zero new `devDependencies`.** Two model families: **Anthropic Claude** and **OpenAI**. | Each provider's HTTP JSON endpoint is ~40 lines of typed `fetch`, avoiding SDK version churn and transitive dependencies in `package.json` for a `scripts/`-only tool. Exact endpoints, model ids and structured-output limits are looked up via `find-docs` when Tasks 7 and 11 start. |
| 5 | Open-overlay capture (Task 10): pass initial `local` on capture options only, or add a `local` field to stored `Scenario` records? | **Pass `local` on capture options (`capturePreview({ ..., local })`, `capture(url, { ..., local })`, `<Preview local={...} />`), not on `Scenario`.** Add an optional validated `initialLocal` override on `<Surface>` (and `/dom`) so `<Preview>` opens `local`-bound overlays without host round trips, and give each preview cell a `position: relative; transform: translate(0)` containing block so `position: fixed` overlays stay inside their cell. | Adding `local` to `Scenario` would touch `liveframe-package/1` for a capture-only need. Capture-time `local` is browser-local UI state validated against `manifest.local` before any cell is captured (law 1, law 4) and leaves stored packages untouched. |

---

## 1. Tree facts the shapes rest on

From the re-check of 2026-12-14 against `e93eb0e` (after plans 049–054). All moved citations are listed in §16.

- **Authoring & MCP.** `AuthoringOptions` `src/authoring/index.ts:39-65`. `elementsSchemaModule` `:268-283`. `generatedManifest` `:290-304`. `digestModule` `:306-324`. `capturePreview` `:527-566`. `createAuthoring` `:569-730` (`exclusive = queue()` `:589`, `packDraft` `:688-706`, `renderScenarios` `:707-717`). `checkAll` `src/authoring/checks.ts:10-34`. MCP tools: `registerCatalogTools` `src/cli/mcp.ts:110-185`, `registerDraftTools` `:401-448`, `registerCaptureTool` `:473-509` (currently 9 tools total).
- **Preview & capture.** `PreviewSession` `src/preview/authoring.ts:10-27`. `PreviewBinding` `:30-34`. `AuthoringConfig` `:37-76` (includes `runner`, `trustDrafts`, `urlHosts`, `libraries`, `captureAllowHosts`, `maxCaptureCells`, `exposeMeta`, `draftRoot`, `preview`). `createPreview` `src/preview/session.ts:20-234` (`run` `:92-115`, `validateTree` `:112`, `setState` `:118-138`, `action` `:141-160`, `update` `:163-183`, `render` `:184-209`). `CaptureSession` `src/preview/capture/index.ts:55-69`, `capture` `:389-448`. `playwrightBackend` `src/preview/capture/playwright.ts:12-139` (`waitReady` `:43-48`, `screenshot` `:86`, `ariaSnapshot` `:87`, `layout` `:88-128`). `<Preview>` `src/preview/react/preview.tsx:51-224` (`data-lf-ready` `:135-136`, `data-lf-cell` `:173`).
- **Overlays & local state.** `<Surface>` renders its wrapper `div` and sibling `<div data-lf-portal="" />` right inside its parent (`src/react/renderer.tsx:571-603`), so inside `<Preview>` each cell `<section data-lf-cell>` already owns its own `[data-lf-portal]`, never shared across cells. However, `<section data-lf-cell>` currently has only `style={{ width }}` (`src/preview/react/preview.tsx:176`) with no containing block for `position: fixed` overlays, and `SurfaceCore` initializes `core.local` solely from `facts(core).local.initial` (`src/surface/core.ts:1899`) with no capture-time override. `openOverlay` lives in `src/dom/overlay.ts:106` (plan 048 LF-50).
- **Packages & plan 053 helpers.** `WidgetPackage` `src/formats/package.ts:33-44` (holds `code?: string` or `template?: Template`, never TSX sources). `pack()` `src/pack/pack.ts:112-146`. `verifyPackage()` `src/pack/verify.ts:240-249`. `classifyPackageChange(prev, next, capabilities)` `src/pack/change.ts:173-197` (returns `Result<PackageChange>` with `{ privilege, contract, content }`; requires matching `manifest.id` and `catalogId`). `diffPlacement` `src/store/customize.ts:112-130`, `rebasePlacement` `:150-198` (operate on stored `Placement` records). `diffTrees(prev, next, options?)` `src/validate/patch.ts:509-555` (requires matching `catalogId`, `surfaceId`, and `next.revision > prev.revision`).
- **Templates & elements (plan 054).** `validateTemplateShape` / `validateTemplate` `src/template/document.ts:1012-1044`. `renderElements` `src/sdk/elements.ts:239-244`, `renderBound` `:254-260`, `checkBound` `:321-331`, `ephemeralManifest` `:385-423` (already takes `sources`, `local`, `initialLocal`, `navigate`, `state`). Plan 054's approved decision (`2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md`, item 6) uses `unknown-name` (not a new `undeclared-source` kind) when a bound surface reads an undeclared source.
- **Generators & current digest measurements.** `generateElementsSchema` `src/sdk/gen.ts:662-740` (uses `oneOf` `:677`, `required: ["kind"]` `:683`, recursive `$ref: "#/$defs/element"` `:721`). `SUBSET_DROPPED` / `structuredSubset` `:1148-1183`. `generateTemplateSchema` `:1191-1334`. `DigestOptions` `:1337-1348`. `digestKind` `:1710-1735` (already includes `viewState` `:1731` and `handle<resource>` via `digestType` `:1404-1405`). `digestCapabilities` `:1737-1767` (already includes `## Resources` `:1756`). `generateDigest` `:1789-1828`. Measured on `e93eb0e`:
  - `src/__tests__/fixtures/widgets/catalog.digest.md`: **16,474 chars** (25 kinds; 1-line index lines: **1,296 chars**).
  - `packages/starter/src/catalog.digest.md`: **23,801 chars** (99.2% of 24,000; 38 kinds; 1-line index lines: **3,562 chars**).
  - `packages/starter/src/catalog.v2.digest.md`: **23,992 chars** (99.97% of 24,000; 38 kinds; 1-line index lines: **3,562 chars**).
- **Host pipeline & errors.** `bindSources` `src/formats/manifest.ts:427-470`. `fitData` `src/host/render.ts:101-123`. `LiveframeError["kind"]` `src/errors.ts:4-31` (26 kinds; `not-admitted` is the newest additive kind). `baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register` lives in `src/__tests__/api-stability.test.ts:117` and passes on `e93eb0e`.
- **Available skills.** No `claude-api` skill is installed in this environment; Tasks 7, 11 and 12 use `find-docs` (`bunx ctx7@latest`) and current official provider docs instead.

---

## 2. A — Shared surface: `PackageRef`, hooks and `not-offered`

- **A.1 `PackageRef`.** One shared package reference type (exported from `/preview` and `/authoring`):
  ```ts
  export type PackageRef = {
    readonly id: string;
    readonly version: string;
    readonly hash: string;
  };
  ```
  Validated everywhere as a plain object with `id` (manifest id pattern, ≤ 64 chars), `version` (semver pattern, ≤ 64 chars), `hash` (`^sha256-[0-9a-f]{64}$`), and no extra keys. Malformed inputs return `invalid-document` at the offending field pointer.
- **A.2 `AuthoringHooks`.** Four optional host-supplied functions added to `AuthoringOptions` (`src/authoring/index.ts`) and `AuthoringConfig` (`src/preview/authoring.ts`):
  ```ts
  export type LoadedPackage = {
    readonly package: unknown;
    readonly files?: Readonly<Record<string, string>>;
    readonly entry?: string;
  };

  export type AuthoringHooks = {
    readonly loadPackage?: (ref: PackageRef) => Promise<LoadedPackage | undefined>;
    readonly proposeInstall?: (pkg: WidgetPackage) => Promise<{ readonly proposalId: string }>;
    readonly proposePlacement?: (input: {
      readonly package: PackageRef;
      readonly slot: string;
      readonly params: Json;
    }) => Promise<{ readonly proposalId: string }>;
    readonly resolvePreviewSource?: (call: { readonly source: string; readonly params: Json }) => Promise<unknown>;
  };
  ```
  `createPreview` (`src/preview/session.ts`) takes only `resolvePreviewSource` (it does not open packages or propose installs/placements). `AuthoringOptions` and `AuthoringConfig` extend `AuthoringHooks`.
- **A.3 New error kind `not-offered`.** Added to `LiveframeError["kind"]` (`src/errors.ts`) and spec §10:
  > `not-offered` — The host did not configure the optional hook this authoring operation requires (§13).
  Every hook-backed operation checks for its hook first (after argument shape validation? No — check hook presence before doing any work, or check argument shape then hook? Checking hook presence right away on `open`, `proposeInstall`, `proposePlacement`, and checking `live === true` against `resolvePreviewSource` / `PackageRef` sides against `loadPackage` ensures a caller learns immediately that the host does not offer the capability). All six new MCP tools (`open_package`, `patch_template`, `diff_packages`, `propose_install`, `propose_placement`, `check_elements`) are always registered, so `/authoring` and MCP always expose the same surface and errors (Rule 3).
- **A.4 Hook safety (law 4).** Every hook is untrusted host I/O:
  - A thrown error or rejected promise is caught and turned into `{ kind: "render-failed", pointer, message }` with a **fixed library message**; the hook's own error text is never returned to the agent.
  - Every return value is validated before use (`verifyPackage` + pin check for `loadPackage`; non-empty string `proposalId` ≤ 256 chars for proposals; JSON + lone-surrogate + capability result schema for `resolvePreviewSource`).
- **A.5 One surface, two faces.** Summary of new operations and MCP tools:

  | `/authoring` method | MCP tool | Hook required | MCP annotations (`readOnly`, `destructive`, `idempotent`, `openWorld`) |
  | --- | --- | --- | --- |
  | `open(ref)` | `open_package` | `loadPackage` | `true`, `false`, `true`, `false` |
  | `patchTemplate({ operations })` | `patch_template` | none | `false`, `false`, `false`, `false` |
  | `diff(input)` | `diff_packages` | `loadPackage` (only if `a` or `b` is a `PackageRef`) | `true`, `false`, `true`, `false` |
  | `proposeInstall()` | `propose_install` | `proposeInstall` | `false`, `false`, `false`, `true` |
  | `proposePlacement(input)` | `propose_placement` | `proposePlacement` | `false`, `false`, `false`, `true` |
  | `checkElements(input)` | `check_elements` | none | `true`, `false`, `true`, `false` |

  (Note: `open_package` mutates the session's current draft, like switching what draft is loaded, while reading no external state and writing nothing to the host; Task 2 AC explicitly marks `open_package` `readOnlyHint: true` because it writes nothing to the host.)

---

## 3. O — Open an installed package (`open` / `open_package`, LF-57, Task 2)

- **O.1 Session adoption.** `PreviewSession` (`src/preview/authoring.ts`, `src/preview/session.ts`) gains one method:
  ```ts
  adopt(pkg: WidgetPackage): Result<WidgetPackage>;
  ```
  It verifies `pkg` with `verifyPackage(pkg, { catalog, capabilities, limits, libraries })` (never trusting an unverified object even if called directly on a session!), compiles the validator with `urlHosts`, sets it as current, clears `current` render and intent `log`, and returns `{ ok: true, value: verified }`. On failure, the previous package, selection and intent log stay unchanged.
- **O.2 `authoring.open(ref)`** runs inside the `exclusive` queue:
  1. If `!options.loadPackage`, return `not-offered` at `""` ("This host does not offer loadPackage").
  2. Validate `ref` as `PackageRef` (`invalid-document` at `/id`, `/version`, `/hash`).
  3. Call `await options.loadPackage(ref)`. On throw, return `render-failed` at `""` ("loadPackage hook failed"). If `undefined`, return `not-found` at `""` ("Package not found"). If not a plain object or missing `package`, return `invalid-document` at `""` ("Expected an object with package").
  4. Verify `loaded.package` with `verifyPackage(loaded.package, { catalog, capabilities, limits, libraries })` (no widget code runs). On failure, return those errors without touching the session.
  5. Pin check against `ref`:
     - `verified.manifest.id !== ref.id` → `invalid-document` at `/id` ("Package id does not match the requested reference").
     - `verified.manifest.version !== ref.version` → `invalid-document` at `/version` ("Package version does not match the requested reference").
     - `verified.hash !== ref.hash` → `hash-mismatch` at `/hash` ("Package hash does not match the requested reference").
  6. Source check:
     - **Template package (`verified.template !== undefined`):** adopt into `session`, set `state.packed = verified`, `state.current = undefined`. Return:
       ```ts
       {
         id: verified.manifest.id,
         version: verified.manifest.version,
         hash: verified.hash,
         kind: "template",
         manifest: exposeMeta ? verified.manifest : omitMeta(verified.manifest),
         scenarios: verified.scenarios,
         template: verified.template,
       }
       ```
       (Internally `state.packed` keeps the full verified package including `manifest.meta`, so `patchTemplate` preserves `meta` even when `exposeMeta` is `false`.)
     - **Code package (`verified.code !== undefined`):** check `loaded.files` and `loaded.entry`. Only if `loaded.files` is a plain object of strings AND `typeof loaded.entry === "string"` AND `pack({ files: loaded.files, entry: loaded.entry, manifest: verified.manifest, scenarios: verified.scenarios }, { catalog, capabilities, limits, libraries })` succeeds with `repacked.value.hash === verified.hash`, accept them (`sourcesAvailable: true, entry: loaded.entry, files: loaded.files`). Otherwise drop `loaded.files`/`loaded.entry` and return `sourcesAvailable: false` (never returning unproved files). Adopt `verified` into `session`, set `state.packed = verified`, `state.current = undefined`, and return:
       ```ts
       {
         id: verified.manifest.id,
         version: verified.manifest.version,
         hash: verified.hash,
         kind: "code",
         manifest: exposeMeta ? verified.manifest : omitMeta(verified.manifest),
         scenarios: verified.scenarios,
         sourcesAvailable: true, entry, files, // or sourcesAvailable: false
       }
       ```
- **O.3 Security.** No runner is invoked during `open`. A refused package (invalid shape, bad hash, wrong id/version) never touches `session` or `state.packed`.

---

## 4. P — Structural template patch (`patchTemplate` / `patch_template`, LF-57, Task 3)

- **P.1 Pure core function (`src/template/patch.ts`, exported from `src/template/index.ts`).** Host-API-free, no authoring dependency:
  ```ts
  export type TemplatePatchOp =
    | { readonly op: "set"; readonly pointer: string; readonly value: Json }
    | { readonly op: "insert"; readonly pointer: string; readonly value: Json }
    | { readonly op: "remove"; readonly pointer: string };

  export const TEMPLATE_PATCH_LIMITS = { operations: 64, bytes: 262_144 } as const;

  export function patchTemplate(
    template: unknown,
    operations: unknown,
    options?: { readonly maxOperations?: number; readonly maxBytes?: number },
  ): Result<Template>;
  ```
- **P.2 Bounds checked before any work:**
  - `operations` must be an array of `1 .. maxOperations` (default `64`, capped at `64`). `0` operations → `invalid-document` at `/operations`. `> maxOperations` → `limit-exceeded` at `/operations`.
  - UTF-8 byte length of `JSON.stringify(operations)` checked with `utf8Length(..., maxBytes)` (default `262_144` = 256 KiB): over bound → `limit-exceeded` at `/operations` before cloning or walking `template`.
  - Every `value` is checked with `validateJson`.
- **P.3 Pointer and operation rules (RFC 6901):**
  - `pointer` must be a non-empty string starting with `/` (`""` is rejected as `invalid-prop` at `/operations/<i>/pointer`; replacing the whole document uses `pack_draft`).
  - Segments decode `~1` → `/` and `~0` → `~`; any malformed `~` escape (not followed by `0` or `1`) is `invalid-prop` at `/operations/<i>/pointer`.
  - Any segment equal to `__proto__`, `constructor`, or `prototype` is refused with `invalid-prop` at `/operations/<i>/pointer` before any read or write.
  - Array indices must match `^(0|[1-9][0-9]*)$` (or `"-"` for `insert` only). Non-numeric or leading-zero indices on arrays are `invalid-prop` at `/operations/<i>/pointer`.
  - Operations apply sequentially on a deep clone of `template` (never mutating the input):
    - **`set`**: walks to parent (missing intermediate → `not-found` at `/operations/<i>/pointer`). On an object, sets `parent[key] = clone(value)` (create or replace). On an array, requires `0 <= idx < parent.length` (else `not-found`) and replaces `parent[idx]`. On a primitive parent → `invalid-prop`.
    - **`insert`**: walks to parent (missing → `not-found`). Parent must be an array (else `invalid-prop`). Index `"-"` appends; integer `0 <= idx <= parent.length` splices in at `idx` (`idx > parent.length` → `not-found`).
    - **`remove`**: walks to parent (missing → `not-found`). On an object, requires `Object.hasOwn(parent, key)` (else `not-found`) and deletes it. On an array, requires `0 <= idx < parent.length` (else `not-found`) and splices it out.
- **P.4 Authoring & MCP (`authoring.patchTemplate({ operations })` / `patch_template`).**
  - Runs in the `exclusive` queue.
  - No `state.packed` → `not-found` at `""` ("Call pack_draft or open before patch_template").
  - `state.packed.template === undefined` → `invalid-document` at `""` ("Current draft is a code package; patch_template applies to templates only").
  - Applies `patchTemplate(state.packed.template, operations)`; if failed, returns those errors and keeps `state.packed` and `state.current` unchanged.
  - Calls `session.update({ template: patched, manifest: state.packed.manifest, scenarios: state.packed.scenarios })` — the exact same install validation, `TEMPLATE_LIMITS.bytes` (1 MiB) check, library-linking and hashing path as `pack_draft`.
  - On failure, returns install errors rooted at `/template/...` and keeps the previous draft current. On success, updates `state.packed`, clears `state.current`, and returns `PackedDraft` (identical to `pack_draft`).

---

## 5. D — Compare two versions (`diff` / `diff_packages`, LF-57, Task 4)

- **D.1 Input and output shapes:**
  ```ts
  export type DiffSide = "draft" | PackageRef;

  export type DiffInput = {
    readonly a: DiffSide;
    readonly b: DiffSide;
    readonly capture?: CaptureInput;
  };

  export type ScenarioDiff =
    | { readonly scenario: string; readonly patch: TreePatch }
    | { readonly scenario: string; readonly only: "a" | "b" }
    | { readonly scenario: string; readonly errors: { readonly a?: readonly LiveframeError[]; readonly b?: readonly LiveframeError[] } };

  export type PackageDiff = {
    readonly a: PackageRef;
    readonly b: PackageRef;
    readonly manifest: PackageChange;
    readonly scenarios: readonly ScenarioDiff[];
    readonly captures?: {
      readonly a: readonly AuthoringCaptureCell[];
      readonly b: readonly AuthoringCaptureCell[];
    };
  };
  ```
- **D.2 Resolving sides (law 4).**
  - `"draft"` uses `state.packed` (if absent → `not-found` at `/a` or `/b`).
  - A `PackageRef` loads and verifies through the exact same `loadPackage` + `verifyPackage` + pin check helper as `open` (absent hook → `not-offered` at `/a` or `/b`; missing package → `not-found`; hash mismatch → `hash-mismatch`). Neither side replaces `state.packed`, `state.current`, or `session`'s package/intents.
- **D.3 Manifest delta (plan 053 handoff).** Calls `classifyPackageChange(pkgA, pkgB, capabilities)` (`src/pack/change.ts:173`) directly as it stands. If it fails (e.g., two different widget ids), `diff` returns those errors without rendering.
- **D.4 Scenario tree deltas.**
  - Collect scenario names across `pkgA` and `pkgB` in deterministic order (`pkgA` order, then `pkgB`-only names).
  - Scenario only in `pkgA` → `{ scenario, only: "a" }`; only in `pkgB` → `{ scenario, only: "b" }`.
  - Shared scenario: render `pkgA` and `pkgB` through `runner.render` using `state.surfaceId`, revision `rA = ++state.revision` for `a` and `rB = ++state.revision` for `b` (`rB > rA`, required by `diffTrees`), validating each tree with its own compiled validator (`catalog`, `capabilities`, `manifest`, `urlHosts`, `limits`) before comparing.
  - If either side fails to render or validate, record `{ scenario, errors: { ...(aFailed), ...(bFailed) } }` and continue comparing the remaining scenarios.
  - When both succeed, call `diffTrees(treeA, treeB)` (`src/validate/patch.ts:509`). Bound each returned `patch` to `MAX_TREE_BYTES` (256 KiB): if over bound, record `{ scenario, errors: { b: [{ kind: "limit-exceeded", ... }] } }` (or fail the call? Recording per-scenario `limit-exceeded` lets other scenarios still compare cleanly).
- **D.5 Capture pair (optional `capture`).**
  - Only runs when `input.capture` is provided.
  - Shared scenarios between `pkgA` and `pkgB` are the default capture scenario set (if `capture.scenarios` is given, every name must exist in both sides; else `unknown-name` at `/capture/scenarios`).
  - **Combined cell bound:** both sides together count against `maxCaptureCells` (`2 × cellsPerSide <= maxCaptureCells`). Checked BEFORE capturing any cell: `diff` computes the cell count (or passes `maxCells: Math.floor(maxCaptureCells / 2)` — refusing with `limit-exceeded` citing `maxCaptureCells` and the total `2 × cellsPerSide` requested).
  - **Session isolation:** while `diff` captures inside the `exclusive` queue, `boundSession` and `binding.package()` temporarily delegate to an isolated `PreviewSession` adopted with `pkgA`, then one adopted with `pkgB`, and restore normal delegation in `finally`. `state.packed`, `state.current`, `state.session` and `session.intents()` are unchanged before and after `diff`.
  - MCP `diff_packages` attaches image content for side `a` cells then side `b` cells, each labelled `a: <scenario> @<width>px` / `b: <scenario> @<width>px` with its accessibility snapshot.
- **D.6 Plan 053 handoff on `diffPlacement` and `rebasePlacement`.** `diffPlacement` and `rebasePlacement` operate on stored `Placement` records, which authoring does not hold (law 4). `diff` calls `classifyPackageChange` directly; the app's own `proposeInstall` / `proposePlacement` hook calls `rebasePlacement` and `diffPlacement` against its store (documented in `docs/mcp.md` and `docs/adopters-0.5.md`).

---

## 6. R — Propose install and propose placement (`proposeInstall`, `proposePlacement`, LF-57, Task 5)

- **R.1 `authoring.proposeInstall()` / MCP `propose_install`.**
  - Runs in `exclusive`.
  - If `!options.proposeInstall` → `not-offered` at `""` ("This host does not offer proposeInstall").
  - If `!state.packed` → `not-found` at `""` ("Call pack_draft or open before propose_install").
  - Calls `await options.proposeInstall(structuredClone(state.packed))` (the exact current packed and verified package whose hash was previewed).
  - Validates the hook's answer: plain object with `typeof proposalId === "string"`, `1 <= proposalId.length <= 256`, no lone surrogates. On throw or invalid return → `{ ok: false, errors: [{ kind: "render-failed", pointer: "", message: "proposeInstall hook failed" }] }` (fixed text; hook exception message is never returned).
  - Returns `{ ok: true, value: { proposalId, package: { id, version, hash } } }`.
- **R.2 `authoring.proposePlacement(input)` / MCP `propose_placement`.**
  - Runs in `exclusive`.
  - If `!options.proposePlacement` → `not-offered` at `""` ("This host does not offer proposePlacement").
  - Validates `input`: plain object `{ package: PackageRef, slot: string, params: Json }`, no unexpected keys. `slot` must satisfy the placement slot name rule (`1..64` chars, `[A-Za-z0-9._-]+`, matching `src/formats/records.ts`). `params` must pass `validateJson`.
  - If `state.packed` matches `input.package` (`id`, `version`, `hash`), validates `input.params` against `state.packed.manifest.params` before calling the hook (`invalid-prop` at `/params...`).
  - Calls `await options.proposePlacement({ package, slot, params })`.
  - Validates `{ proposalId }` (1..256 chars); on throw or bad answer → fixed `{ kind: "render-failed", pointer: "", message: "proposePlacement hook failed" }`.
  - Returns `{ ok: true, value: { proposalId } }`.
- **R.3 Spec §14 rule 2.** Neither operation writes to any store, installs any package, writes any placement, or approves anything. Proposal persistence, review, `rebasePlacement`, `diffPlacement` and approval belong exclusively to the app.

---

## 7. G — Digest by kind and short index (LF-59, Task 6)

- **G.1 `DigestOptions` additions (`src/sdk/gen.ts:1337`):**
  ```ts
  export type DigestOptions = {
    readonly capabilities?: Capabilities;
    readonly local?: ObjectSchema;
    readonly budget?: number;
    readonly manifest?: Manifest;
    readonly bound?: boolean;
    /** Emit only the named kinds using the exact same per-kind text as the whole digest. */
    readonly kinds?: readonly string[];
    /** Emit a short index: writing rules, style/capabilities summary, and one line per kind with no prop detail. */
    readonly index?: boolean;
  };
  ```
- **G.2 Validation.**
  - `index: true` combined with `kinds` → throws `LiveframeFailure` (`invalid-document` at `/index`, "Cannot combine index and kinds").
  - `kinds` empty (`[]`) → throws `LiveframeFailure` (`invalid-document` at `/kinds`, "Expected at least one kind").
  - Any unknown kind in `kinds` (not in `ephemeralKinds(catalog).definitions`) → throws `LiveframeFailure` with `kind: "unknown-component"` at `/kinds/<index>`, naming the declared kinds in `expected`.
- **G.3 Output forms.**
  - **Neither `index` nor `kinds`:** byte-identical to today's `generateDigest` output.
  - **`index: true`:** header, catalog description, `digestWriting`, `digestExpressions` (if `local`), `digestBound` (if `bound`), `digestStyle`, `digestIcons`, then `## Kinds` with one line per kind:
    ```markdown
    Request full prop, event and style detail for specific kinds with `liveframe gen --digest --kinds <a,b>` or MCP `generated_types({ module: "digest", kinds: [...] })`.

    - `<kind>` — <description> (children: <children>[; parents: <parents>][; deprecated])
    ```
    followed by `digestCapabilities` (if `capabilities`). No per-kind props, variants, axes, events, `viewState` or style-prop lines.
  - **`kinds: [...]`:** header (`# <catalogId>` + generated notice), then `## Kinds` with `selected.flatMap(digestKind)` in catalog order, reusing `digestKind` (`src/sdk/gen.ts:1710-1735`) untouched — so every `### <kind>` section is byte-identical to the matching section of the whole digest, including `viewState`, `handle<resource>`, `draggable`, `parents`, `axes`, `events` and `style`. If `capabilities` is given and any selected kind references a `handle<resource>` prop or event carry, `## Resources` lists those referenced resources (from `digestCapabilities`).
- **G.4 CLI, `/authoring`, MCP and starter.**
  - CLI `liveframe gen <catalog.json> --digest`: adds `--index` and `--kinds <a,b,...>`.
  - `authoring.generatedTypes` and MCP `generated_types`: adds optional `kinds?: string[]` and `index?: boolean` (accepted only when `module === "digest"`, else `invalid-document` at `/kinds` or `/index`).
  - Starter exports `./catalog.index.md` and `./catalog.v2.index.md` (with `register-0.5.0-starter.json` entries).
  - **Budgets in `gen:check`:**
    - Existing whole-digest budgets stay unchanged (`20,000` proof, `24,000` starter).
    - Index budgets: **10,000** chars (proof), **12,000** chars (starter and starter v2) — measured ~7,100 chars for starter on `e93eb0e`.
    - By-kind slice budgets in `gen:check`: **4,000** chars for one representative 3-kind slice on proof and one (`table,tableRow,tableCell`) on starter.

---

## 8. S — Strict structured-output schema and normaliser (LF-59 & backlog, Task 7)

- **S.1 Options on both generators (`src/sdk/gen.ts`):**
  - `ElementsSchemaOptions` and `TemplateSchemaOptions` each gain:
    ```ts
    /** Emit a strict structured-output form (no recursive $ref, all properties required, strict unions). */
    readonly strict?: boolean;
    /** Nesting depth for `strict` (integer 1..12; default 6 for elements, 4 for templates). */
    readonly depth?: number;
    ```
  - `depth` without `strict: true` or outside integer `1..12` throws `LiveframeFailure` (`invalid-document` at `/depth`).
  - `strict: true` combined with `structuredSubset: true` throws `LiveframeFailure` (`invalid-document` at `/structuredSubset`, "strict already produces a structured-output subset"). Existing `structuredSubset: true` without `strict` is byte-identical to today.
  - CLI: `--strict` and `--depth <n>` on `--elements-schema` and `--template-schema`. `/authoring` and MCP `generated_types`: `strict?: boolean` and `depth?: number` (valid only for `elementsSchema` and `templateSchema`).
- **S.2 Strict schema rules (verified against live provider docs before coding in Task 7):**
  1. **Unrolled recursion:** no `$ref` cycle anywhere in the schema. `element` / `node` unrolls to `element_0 .. element_<depth>` (or `node_0 .. node_<depth>`), where level `0` omits recursive `children` (or allows only empty `children: []` / leaf kinds) and expression recursion unrolls to `expr_0 .. expr_<exprDepth>` (capped at `min(depth, 4)`).
  2. **Closed, all-required objects:** every object schema has `additionalProperties: false` and `required` listing every key in `properties`.
  3. **Explicit encoding for absent optional fields:**
     - Any optional member whose ordinary schema does **not** allow `null` (element fields `key`, `variant`, `$anchor`, `props`, `style`, `events`, `when`, `bind`, `focus`, `children`, template directives `$let`, `$if`, `$each`, non-nullable optional props, style/event maps) becomes `anyOf: [<strictSchema>, { type: "null" }]`. `null` means absent.
     - Any optional catalog prop whose ordinary schema **does** allow `null` (`nullable: true` and not required) becomes `anyOf: [{ type: "object", additionalProperties: false, required: ["$absent"], properties: { $absent: { enum: [true] } } }, <strictNullableSchema>]`, so `null` (present null value) and `{ $absent: true }` (omitted prop) stay distinct.
     - Required nullable props need no wrapper: `null` stays `null`.
  4. **Open dictionaries (`additionalProperties: <schema>`):** strict modes forbid dynamic object keys (`additionalProperties !== false`). Open maps in strict mode (`template.components`, `$use.with`, `json` objects, expression object constructors) are encoded as `{ type: "object", additionalProperties: false, required: ["$entries"], properties: { $entries: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "value"], properties: { key: { type: "string" }, value: <valueSchema> } } } } }`.
  5. **Keyword subset & unions:** reuses `structuredSubset` (`oneOf` → `anyOf`, unsupported keywords dropped) plus any additional keyword adjustment required by the live provider docs looked up at Task 7 start (e.g., `const: v` → `enum: [v]` if required).
  6. **Size & complexity guard:** Task 7 records the looked-up provider schema limits (bytes, parameters/properties, nesting depth, `anyOf` branch counts) in `plans/evidence/055-strict-schema-run.md` and measures the starter schema at every depth `1..12`. Generating a strict schema that exceeds the recorded limit throws `LiveframeFailure` (`limit-exceeded` at `/depth`). The generated schema's `description` names the provider and date it was verified against.
- **S.3 Normaliser (`src/sdk/strict.ts`, exported from `/sdk`):**
  ```ts
  export function normalizeStrictElements(input: unknown, catalog: Catalog): unknown;
  export function normalizeStrictTemplate(input: unknown, catalog: Catalog, options?: { readonly bound?: boolean }): unknown;
  ```
  (Uses American `normalize*`, matching existing `normalizeLocalWrites` / `normalizeFromLocal` in `src/sdk/intents.ts:88,114`.)
  - Pure, host-API-free, non-mutating. Strips `null` from non-nullable optional positions, strips `{ $absent: true }` from optional nullable props while preserving `null`, and expands `{ $entries: [{ key, value }] }` back into plain objects (refusing `__proto__`, `constructor`, `prototype` keys).
  - **Security (law 2):** the normaliser does NOT validate catalog rules; `renderElements`, `renderBound`, and `validateTemplate` remain the sole authority.

---

## 9. C — Check element JSON and bound surfaces (`checkElements` / `check_elements`, LF-59, Task 8)

- **C.1 Input and output shapes:**
  ```ts
  export type CheckElementsInput = {
    readonly elements: unknown;
    readonly actions?: readonly string[];
    readonly state?: Json;
    readonly local?: unknown;
    readonly initialLocal?: Json;
    readonly navigate?: boolean;
    /** Plan 054 LF-54: when present, validates `elements` as a data-bound surface (template node grammar). */
    readonly sources?: Manifest["sources"];
    /** Optional sample data for a bound surface; when present, also runs `renderBound` to count rendered nodes. */
    readonly data?: Readonly<Record<string, Json>>;
    /** When true, runs Task 7's strict-form normaliser before checking. */
    readonly strict?: boolean;
  };

  export type CheckedElements = { readonly nodes: number };
  ```
- **C.2 Validation path (no second validator):**
  1. Validate argument shape (`actions` string array, `state` JSON object if given, `local` via `validateLocal`, `initialLocal` with `local`, `navigate` boolean, `strict` boolean, `sources` manifest source map if given).
  2. Build `manifest = ephemeralManifest({ catalogId: catalog.catalogId, actions: actions ?? [], state, local, initialLocal, navigate: navigate ? true : undefined, sources })` (`src/sdk/elements.ts:385`), and compile `validator = compileValidator({ catalog, capabilities, manifest, urlHosts })`. Any undeclared action fails with `undeclared-action`, and any source in `sources` absent from `capabilities.sources` fails with `unknown-name` (matching plan 054's decision — no `undeclared-source` kind).
  3. Normalize `elements` when `strict: true` (`normalizeStrictElements` when `sources === undefined`; `normalizeStrictTemplate(..., { bound: true })` when `sources !== undefined`).
  4. **Ordinary element JSON (`sources === undefined`):** run `renderElements(doc, { validator, surfaceId: "check", revision: 1, limits })` (`src/sdk/elements.ts:239`). Return `{ ok: true, value: { nodes: countNodes(tree.root) } }` or its errors with pointers into `elements`.
  5. **Data-bound surface (`sources !== undefined`):** run `checkBound(doc)` + `validateTemplate(template, { catalog, capabilities, manifest, limits })` (which checks all LF-53 operators, expressions, and `data.<alias>` paths — reporting an undeclared source at the `$path` as `unknown-name` per plan 054!). If `data !== undefined`, also run `renderBound(doc, { data, state }, { validator, surfaceId: "check", revision: 1, limits })` and return `{ nodes: countNodes(tree.root) }`; without `data`, return `{ nodes: minStaticNodes }` (the static node count already computed during `validateTemplate`).
- **C.3 Purity.** `checkElements` never writes `state.packed`, `state.current`, or `session.intents()`, and never returns the tree (output bounded by `DEFAULT_MAX_ERRORS`).

---

## 10. L — Read-only live-data preview (`resolvePreviewSource`, LF-61, Task 9)

- **L.1 Config & session surface.**
  - `resolvePreviewSource?: (call: { readonly source: string; readonly params: Json }) => Promise<unknown>` is added to `createPreview` options (`src/preview/session.ts`), `AuthoringOptions` (`src/authoring/index.ts`), and `AuthoringConfig` (`src/preview/authoring.ts`).
  - `PreviewSession.render` and `PreviewSession.check` accept an optional `live?: boolean` (default `false`).
  - `authoring.renderScenarios` and MCP `render_scenarios` accept `live?: boolean` (default `false`; non-boolean is `invalid-document` at `/live`). Combining `live: true` with `outcomes: true` is `invalid-document` at `/outcomes` ("Cannot combine outcomes with live").
  - `authoring.capturePreview` and MCP `capture_preview` accept `live?: boolean` (default `false`).
- **L.2 Absent hook.** Any call with `live: true` when `resolvePreviewSource` is not configured returns `{ ok: false, errors: [{ kind: "not-offered", pointer: "/live", message: "This host does not offer resolvePreviewSource" }] }` before any render or browser launch. Fixture renders (`live` omitted or `false`) never call `resolvePreviewSource`.
- **L.3 Source binding and validation (law 2, law 4):**
  1. Compute bound calls via `bindSources(active.manifest, capabilities, { params: selected.scenario.params, state: selected.state, context: selected.context })` (`src/formats/manifest.ts:427`). If binding fails, return its errors.
  2. For each `[alias, call]` in `bound.value`, call `await resolvePreviewSource(call)` once.
  3. Validate the returned value before the widget sees it:
     - If the hook throws, fail closed with `{ kind: "render-failed", pointer: "/data/<alias>", message: "Preview source failed" }` (fixed text; never leaks host exception text).
     - Validate `value` with `validateJson`, check for lone surrogates (reusing the host check), and validate against `compileSchema(capabilities.sources[call.source].result)` at `/data/<alias>`. If any check fails, return those typed errors (`{ ok: false, errors }`) and **never** pass unvalidated data to the runner.
     - (A host that intentionally wants to preview a `sourceOutcome` failure state such as `unauthorized`, `unavailable`, `stale`, `failed`, or `pending` returns `{ status: "failed" }` etc. from the hook, which is valid under the `sourceOutcome` schema and renders the widget's outcome branch.)
  4. Render with `data: resolvedData` in place of `selected.scenario.data`.
- **L.4 Action safety and state transitions.**
  - `resolvePreviewSource` has no dispatch counterpart; the config type cannot express one.
  - `PreviewSession.intent` (`src/preview/session.ts:141-160`) still validates and logs actions only, never dispatching and never calling `resolvePreviewSource`.
  - When `selected.live` is `true`, a `setState` intent updates `selected.state` and re-runs `run(active, current)` (re-binding and re-resolving live sources for the new state).
  - For `capturePreview({ ..., live: true })`, `boundSession` forwards `live: true` to `session.render(...)` while capture runs inside the `exclusive` queue and resets in `finally`, so existing `<Preview>` pages need zero changes to capture live data.
- **L.5 Security documentation.** `docs/security.md` states that live source data enters the rendered tree and preview capture visible to the agent, so `resolvePreviewSource` is where the app enforces viewer identity, authorization and redaction.

---

## 11. V — Capture open overlays inside a preview cell (backlog, Task 10)

- **V.1 Cell overlay containment (`src/preview/react/preview.tsx`).**
  - Each `<section data-lf-cell>` already wraps its own `<Surface>`, which renders both its wrapper `div` and its own `<div data-lf-portal="" />` (`src/react/renderer.tsx:571-603`), so two cells never share an overlay container.
  - To prevent `position: fixed` overlays (modals, sheets, backdrops) from escaping to the viewport and colliding across cells, each cell's `<Surface>` stage container gets `position: relative; transform: translate(0); isolation: isolate` (a CSS containing block for `position: fixed` descendants and an isolated stacking context).
- **V.2 Capturing overflowing overlays (`src/preview/capture/playwright.ts`, `src/preview/capture/index.ts`).**
  - Task 10 first checks Playwright `^1.49.0` and `^1.64.1` via `find-docs` (`locator.screenshot`, `page.screenshot({ clip })`, `locator.ariaSnapshot`) for content inside `[data-lf-portal]` that extends past the cell box (e.g., an absolutely positioned menu or popover hanging below a short trigger).
  - `ariaSnapshot` on `section[data-lf-cell]` already walks `[data-lf-portal]` because the portal is a child of the cell.
  - `layout` (`src/preview/capture/playwright.ts:101`) already walks `[data-lf-node]` inside `[data-lf-portal]`.
  - For `screenshot`, if any visible element inside `[data-lf-portal]` extends outside the cell's bounding box, capture the union bounding box of the cell and its visible portal children (via `page.screenshot({ clip })` or enlarged stage) so the open overlay is never clipped. Keep `CaptureSession` unchanged unless the Playwright lookup shows `CaptureSession` needs a helper.
- **V.3 Opening `local`-bound overlays (`initialLocal` override).**
  - `<Surface>` (`src/react/renderer.tsx`), `/dom` (`mountSurface`) and `SurfaceCore` (`src/surface/core.ts`) gain an optional `initialLocal?: Readonly<Record<string, Json>>` override: on surface creation, each own key is validated against `facts(core).local.schema.properties[key]`; valid keys overlay `manifest.initialLocal`, invalid keys are dropped (and reported via `onEvent` `invalid-local`). Pure browser-local UI state; reaches no host (law 1, law 4).
  - `<Preview>` (`src/preview/react/preview.tsx`) gains an optional `local?: Readonly<Record<string, Json>>` prop (forwarded to each cell's `<Surface initialLocal={...} />`). For uncontrolled `<Preview>`, it also reads `urlName(urlKey, "local")` from the URL query string on mount (JSON object, bounded to 16 KiB; malformed JSON is ignored).
  - `CaptureOptions` (`src/preview/capture/index.ts`), `CaptureInput` (`src/authoring/index.ts`), CLI `liveframe preview capture --local <json-or-file>` (`src/cli/capture.ts`, `src/cli/liveframe.ts`), and MCP `capture_preview` gain optional `local?: Readonly<Record<string, Json>>`.
  - In `authoring.capturePreview`, `local` is validated against `state.packed.manifest.local` BEFORE opening any browser: missing `manifest.local` or any unknown key / type mismatch fails with `invalid-prop` at `/local` or `/local/<key>`.
  - `capture()` appends `local` to the preview URL query parameter (refusing with `not-found` at `/local` if the preview is `controlled: true`, since controlled previews ignore URL params). When `local` is omitted, `index.json` and capture behavior are byte-identical to today.
  - Out of scope (documented in `docs/preview.md`): overlays opened solely by a primitive's internal component state rather than widget `state` or `local`.

---

## 12. E — Agent evaluation harness and release comparison (LF-60, Tasks 11–12)

- **E.1 Layout (repository-only, not published, never imported by `src/`):**
  - `scripts/agent-eval/tasks/*.json`: at least 9 tasks (3 sizes: `small`, `medium`, `large` × 3 authoring paths: `elements`, `template`, `tsx`). Each task specifies `id`, `path`, `size`, `brief`, `context` (which digest/index/schema/types to provide), `manifest` / `actions` / `local` / `sources`, and deterministic structural `assertions` on the resulting `UiTree` (kinds, min node counts, prop/text checks, offered events, local filter behavior) so a valid empty answer fails.
  - `scripts/agent-eval/run.ts`: drives each task through a `ModelAdapter`:
    ```ts
    export type Turn = { readonly role: "user" | "assistant"; readonly content: string };
    export type ModelAdapter = {
      readonly id: string;
      readonly family: string;
      complete(
        turns: readonly Turn[],
        options: { readonly schema?: Json },
      ): Promise<{ readonly text: string; readonly usage: { readonly input: number; readonly output: number } }>;
    };
    ```
    Validates each answer through the library (`checkElements` for elements/bound, `packDraft` + `renderScenarios` for templates and TSX), runs structural assertions, feeds `LiveframeError[]` or assertion failures back as the next turn, and stops at success or `maxTurns` (default `4`, max response `256 KiB`).
  - **Isolation:** TSX tasks run ONLY under `quickjsRunner()` (`@arnilo/liveframe-runner-quickjs`), refusing `inProcessRunner` and `workerRunner`.
  - **Adapters:** `scripts/agent-eval/adapters/scripted.ts` (offline, deterministic, tested in `bun run check`), plus `scripts/agent-eval/adapters/anthropic.ts` and `scripts/agent-eval/adapters/openai.ts` using Bun's built-in `fetch` (zero new `devDependencies`; `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` read strictly from `process.env`, never written to reports, logs or transcripts). Provider endpoints, model ids and structured-output parameters are looked up via `find-docs` when Task 11 starts and recorded in `scripts/agent-eval/README.md`.
- **E.2 Report format and release comparison (`scripts/agent-eval/report.ts`, `compare.ts`):**
  - JSON report (`plans/evidence/055-agent-eval.json`) has required `version: 1`, `date`, `commit`, `command`, `models: [{ id, family }]`, and per-task + summary rows grouped by `(family, path, size, mode: "ordinary" | "strict")`: `firstPassValid`, `finalValid`, `repairTurns`, `inputTokens`, `outputTokens`, `errorsByKind`.
  - Markdown report (`plans/evidence/055-agent-eval.md`) summarizes the rates and links the regeneration command. Raw transcripts write only to `/evidence/agent-eval/` (gitignored).
  - `scripts/agent-eval/compare.ts <prev.json> <next.json>`: requires `version: 1` on both files, compares every shared `(family, path, size, mode)` entry, and lists only those whose `firstPassValid` fell (consumed by plan 056 Task 7).

---

## 13. Bounds and limits enforced

| Area | Bound | Default / Value | Error on breach |
| --- | --- | --- | --- |
| Template patch (`P.2`) | Operations per call | 1..64 | `invalid-document` (0), `limit-exceeded` (>64) at `/operations` |
| Template patch (`P.2`) | Patch payload bytes | 262,144 UTF-8 bytes (256 KiB) | `limit-exceeded` at `/operations` before any work |
| Patched template (`P.4`) | Resulting template size | 1,048,576 bytes (existing `TEMPLATE_LIMITS.bytes`) | `limit-exceeded` via `pack()` |
| Package diff (`D.4`) | Patch per scenario | 262,144 bytes (`MAX_TREE_BYTES`) | `limit-exceeded` on that scenario |
| Package diff capture (`D.5`) | Combined capture cells (`a` + `b`) | `maxCaptureCells` (1..48, default 12; ≤6 per side by default) | `limit-exceeded` before any cell is captured |
| Proposal id (`R.1`, `R.2`) | `proposalId` length | 1..256 chars, valid Unicode | `render-failed` (fixed message) |
| Digest index (`G.4`) | `gen:check` budgets | 10,000 chars (proof), 12,000 chars (starter) | `limit-exceeded` at `/digest` |
| Digest by kind (`G.4`) | `gen:check` 3-kind slice budget | 4,000 chars | `limit-exceeded` at `/digest` |
| Strict schema (`S.1`, `S.2`) | Nesting depth | integer 1..12 (default 6 elements, 4 templates) | `invalid-document` at `/depth`; `limit-exceeded` at `/depth` over provider limit |
| Capture `local` (`V.3`) | URL param serialized size | 16,384 UTF-8 bytes (16 KiB) | `limit-exceeded` at `/local` |
| Eval harness (`E.1`) | Repair turns / turn bytes | 4 turns max, 256 KiB per response | stops turn loop / counts failed turn |

---

## 14. Security and the Four Laws

| Operation / feature | Laws touched | What fails closed | Proof test |
| --- | --- | --- | --- |
| `open` / `open_package` (`O.*`) | Law 2, Law 4 | Absent hook → `not-offered`; thrown hook → fixed `render-failed`; returned package untrusted until `verifyPackage` + id/version/hash pin pass (no runner called); unproved code `files` dropped (`sourcesAvailable: false`, never returned); `manifest.meta` omitted unless `exposeMeta: true`. | `open_refuses_a_package_whose_hash_differs_from_the_reference` (runner spy proves zero execution); `open_accepts_sources_only_when_they_pack_to_the_same_hash`; `open_without_the_hook_reports_not_offered`. |
| `patchTemplate` / `patch_template` (`P.*`) | Law 2 | Bounds checked before cloning; `__proto__`, `constructor`, `prototype` refused; patched result becomes current ONLY via `pack()`; failed patch keeps previous draft. | `patch_refuses_prototype_segments_and_unresolved_pointers`; `patch_that_breaks_the_template_keeps_the_previous_draft`; `patch_over_the_operation_or_byte_bound_is_limit_exceeded_before_any_work`. |
| `diff` / `diff_packages` (`D.*`) | Law 2, Law 4 | `PackageRef` sides go through verified `open` path; every rendered tree validated by its compiled validator before `diffTrees`; combined capture cells checked against `maxCaptureCells` before any capture; current draft and intents untouched. | `diff_keeps_the_current_draft`; `diff_capture_pair_counts_both_sides_against_the_cell_bound`. |
| `proposeInstall`, `proposePlacement` (`R.*`) | Law 4, §14 rule 2 | Absent hook → `not-offered`; thrown hook or missing/bad `proposalId` → fixed `render-failed` (never leaks hook text); only a packed current draft can be proposed for install; library writes no store and approves nothing. | `propose_install_passes_the_current_package_and_returns_the_apps_id`; `propose_without_a_hook_reports_not_offered`; `propose_hook_failure_returns_a_fixed_message`. |
| Strict schema & normaliser (`S.*`) | Law 2 | Schema guides model output only; normaliser refuses prototype keys and never bypasses `renderElements` / `validateTemplate`. | `strict_valid_but_catalog_invalid_document_is_still_rejected`. |
| `checkElements` / `check_elements` (`C.*`) | Law 2, Law 4 | Actions and sources checked against session `capabilities`; undeclared action → `undeclared-action`; undeclared source → `unknown-name`; nothing resolved, dispatched, or stored. | `check_elements_refuses_an_undeclared_action`; `check_elements_leaves_the_draft_and_the_intent_log_untouched`. |
| `resolvePreviewSource` (`L.*`) | Law 2, Law 4 | Absent hook → `not-offered`; thrown hook → fixed `render-failed`; returned data validated against capability result schema before widget sees it; no dispatch hook exists; actions still log only; `docs/security.md` states agent sees live tree/capture so hook enforces viewer policy. | `live_result_that_fails_its_schema_is_a_failed_outcome`; `no_action_dispatches_from_a_live_preview_session`; `live_render_without_the_hook_reports_not_offered`. |
| Open-overlay capture (`V.*`) | Law 1, Law 4 | `local` validated against `manifest.local` before any cell capture (`invalid-prop`); pure browser-local state, cannot name actions or run code; per-cell isolation prevents cross-cell overlay bleed. | `capture_local_value_off_the_schema_is_refused_before_any_cell`; `two_cells_never_share_an_overlay_container`. |
| Eval harness (`E.*`) | Law 1, Law 4 | Keys read only from `process.env`, never written to reports/logs; TSX tasks require isolated `quickjsRunner()`; model outputs enter library only through validating APIs; transcripts gitignored under `/evidence/`. | `report_never_contains_an_environment_key`; `tsx_task_refuses_a_runner_that_is_not_isolated`. |

---

## 15. Proposed spec and roadmap text changes

- **Spec §10 (`docs/spec.md:1736`):** add row to the error-kind table:
  `| not-offered | The host did not configure the optional hook this authoring operation requires (§13). |`
- **Spec §13 (`docs/spec.md:2051`):** update `/authoring` table row count from "nine typed authoring operations" to "fifteen typed authoring operations".
- **Spec §13 (`docs/spec.md:2092`, `2096`, `2110`):** add `--index`, `--kinds`, `--strict`, `--depth` to `liveframe gen`, add the four hooks to `createAuthoring` and `AuthoringConfig`, document `open_package`, `patch_template`, `diff_packages`, `propose_install`, `propose_placement`, `check_elements`, `live` on `render_scenarios`/`capture_preview`, and `local` on `capture_preview`.
- **Spec §13 (`docs/spec.md:2196`):** replace the authoring-only paragraph with:
  > The server is authoring-only (law 4): it holds no store, dispatcher, credentials or data resolver of its own. Its only intent path, `set_state`, applies an offered `setState`; no tool runs, logs or dispatches an action. No tool installs, places or approves a widget. Optional host-supplied hooks may read an installed package (`loadPackage`), resolve read-only source data for a preview (`resolvePreviewSource`), or hand a verified draft or placement to the app's proposal flow (`proposeInstall`, `proposePlacement`); the app decides inside each hook what the agent may see and what happens to a proposal, and every value returned is untrusted until validated. Without a hook, the operation fails with `not-offered`. The bound page receives trees only, never draft code (law 1). The MCP SDK is an optional peer dependency, needed only by this command; a missing SDK is reported with how to install it, and `liveframe gen` runs without it.
- **Spec §14 rule 2 (`docs/spec.md:2240`):** keep rule 2 intact and add one clarifying sentence:
  > 2. Runtime agent tools that install, place or approve widgets stay the app's (`decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`). Authoring's optional `proposeInstall` and `proposePlacement` hooks only hand a draft or placement input to the app's own proposal function and return its opaque id; the library installs, places and approves nothing.
- **Spec §7.2 (`docs/spec.md:833+`):** document `generateDigest({ index, kinds })`, `generateElementsSchema` / `generateTemplateSchema` `{ strict, depth }`, and `normalizeStrictElements` / `normalizeStrictTemplate`.
- **Spec §7.5 (`docs/spec.md:1118-1215`):** document `PreviewSession.adopt`, `resolvePreviewSource` / `live` on preview sessions, per-cell overlay containment, and `local` on `<Preview>` and `capture()`.
- **Roadmap Phase 8 Scope (`roadmap.md:111`):** align with the restated §13 sentence (no store, dispatcher or data resolver of its own; optional host-supplied read and proposal hooks under app policy; no tool installs, places, approves or dispatches).

---

## 16. Citation re-check against `e93eb0e`

Every `file:line` and reference in `plans/055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md` was checked against HEAD `e93eb0e` (after plans 049–054):

| Plan line | Old citation / reference | Status at `e93eb0e` | Correction |
| --- | --- | --- | --- |
| L32 | `src/authoring/index.ts:468`; `src/cli/mcp.ts:110`, `:395` | Moved | `src/authoring/index.ts:569`; `src/cli/mcp.ts:110`, `:401` |
| L55 | `src/formats/package.ts:44` | Exact | `src/formats/package.ts:44` |
| L56 | `docs/spec.md:1826` | Moved | `docs/spec.md:2196` |
| L71 | `docs/spec.md:1746-1826`, `:1855`, `:1085` | Moved | `docs/spec.md:2096-2196`, `:2240`, `:1118-1215` |
| L72 | `src/authoring/index.ts:36-51`, `:468-615`; `src/preview/authoring.ts:10-61`; `src/preview/session.ts:88-109`, `:135-154` | Moved | `src/authoring/index.ts:39-65`, `:569-730`; `src/preview/authoring.ts:10-76`; `src/preview/session.ts:92-115`, `:141-160` |
| L73, L478 | `plans/evidence/039-agent-acceptance.md:70-73` | Exact | `plans/evidence/039-agent-acceptance.md:70-73` |
| L104 | `src/preview/session.ts:157-177`; `src/authoring/index.ts:480` | Moved | `src/preview/session.ts:163-183`; `src/authoring/index.ts:589` |
| L111 | `src/pack/verify.ts:185-194`; `src/pack/pack.ts:76-110` | Moved | `src/pack/verify.ts:240-249`; `src/pack/pack.ts:112-146` |
| L113 | `src/formats/package.ts:33-44`; `src/store/index.ts:14-30` | Partial move | `src/formats/package.ts:33-44`; `src/store/index.ts:17-30` |
| L152 | `src/template/document.ts:832-859` | Moved | `src/template/document.ts:1012-1044` |
| L154 | `src/authoring/index.ts:573-591`; `src/validate/patch.ts:185-235` | Moved | `src/authoring/index.ts:688-706`; `src/validate/patch.ts:509-555` (`diffTrees`; `applyPatch` `:147-155`) |
| L189 | `src/preview/session.ts:106` | Moved | `src/preview/session.ts:112` |
| L194 | `src/validate/patch.ts:185-235`; `src/authoring/index.ts:427-465` | Moved | `src/validate/patch.ts:509-555`; `src/authoring/index.ts:527-566` |
| L196 | `src/authoring/checks.ts:10-35` | Exact | `src/authoring/checks.ts:10-34` |
| L209 | `src/cli/mcp.ts:467-503` | Moved | `src/cli/mcp.ts:473-509` |
| L236 | `docs/spec.md:1850-1866`, `:1826` | Moved | `docs/spec.md:2235-2256`, `:2196` |
| L266–267 | `src/sdk/gen.ts:1416-1435`, `:1133-1140` | Moved | `src/sdk/gen.ts:1710-1735`, `:1337-1348` |
| L272 | `src/sdk/gen.ts:1133-1489`; `src/cli/liveframe.ts:170-280` | Moved | `src/sdk/gen.ts:1337-1828`; `src/cli/liveframe.ts:231-405` |
| L308, L316, L318 | `src/sdk/gen.ts:539-614`, `:1010-1130`, `:966-1002`, `:966`, `:549-557`, `:594` | Moved | `src/sdk/gen.ts:662-740`, `:1191-1334`, `:1148-1183`, `:1147`, `:676-685`, `:721` |
| L301, L312, L466, L472, L515 | `claude-api` skill | Not installed | Replace with `find-docs` (`bunx ctx7@latest`) + official provider documentation |
| L346 | `undeclared-source` error kind | Superseded by plan 054 | `unknown-name` (`decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md`, item 6) |
| L350, L356 | `src/sdk/elements.ts:227-231`, `:267-298`, `:215-313` | Moved | `src/sdk/elements.ts:239-244` (`renderElements`), `:254-260` (`renderBound`), `:385-423` (`ephemeralManifest`), `:231-438` |
| L358 | `src/authoring/index.ts:212-233` | Moved | `src/authoring/index.ts:268-324` |
| L384, L388 | `src/preview/session.ts:135-154`, `:88-109`; `src/formats/manifest.ts:394-428` | Moved | `src/preview/session.ts:141-160`, `:92-115`; `src/formats/manifest.ts:427-470` |
| L397 | `docs/spec.md:1826` | Moved | `docs/spec.md:2196` |
| L427 | `src/preview/capture/index.ts:54-68` | Moved | `src/preview/capture/index.ts:55-69` |
| L436 | `docs/spec.md:1085`; `src/preview/react/preview.tsx:120-157`; `src/preview/capture/playwright.ts:28-80` | Moved | `docs/spec.md:1215`; `src/preview/react/preview.tsx:133-176`; `src/preview/capture/playwright.ts:42-130` |
| L551 | `references/liveframe.md` §5 | Skill-relative path | `.agents/skills/create-plan/references/liveframe.md` §5 |

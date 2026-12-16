# Let a coding agent write widgets

`liveframe mcp <config-module>` is an [MCP](https://modelcontextprotocol.io) server
over stdio. Point a coding agent at it and the agent can read your catalog, write
a draft widget, render it, and look at screenshots — all without shell access to
your repo, your database or your preview page.

**It is authoring only.** The server holds one preview session. It can pack and
render drafts, open installed packages through your optional `loadPackage` hook,
and hand a verified draft or placement input to your optional `proposeInstall`
and `proposePlacement` hooks. Your app controls access and approval. No tool
installs, places or approves a widget or runs an action (law 4). Draft code runs
only inside your runner, on your backend; the browser receives validated trees
(law 1). The normative contract for `liveframe mcp` is spec §13; sessions and
pages are described in [the preview guide](preview.md).

For a running demo host, the [demo agent walkthrough](demo-agent.md) supplies
the CLI preview binding and HTTP install/place steps. MCP tools never perform
those host mutations.

## In-process authoring

Use `@arnilo/liveframe/authoring` to call the same operations from a backend service or agent host without MCP or stdio:

```ts
import { createAuthoring } from "@arnilo/liveframe/authoring";

// catalog and capabilities have already passed validateCatalog/validateCapabilities.
// runner, preview and capture are supplied by your host.
const authoring = createAuthoring({ catalog, capabilities, runner, preview, capture });
try {
  const packed = await authoring.packDraft({ files, entry, manifest, scenarios });
  if (!packed.ok) throw new Error(JSON.stringify(packed.errors));
  const checked = await authoring.renderScenarios();
  const captured = await authoring.capturePreview({ widths: [360] });
} finally {
  await authoring.close();
}
```

All fifteen methods return `Promise<Result<T>>`, with the same errors and bounds as the tools below. Their names are `listPrimitives`, `listVocabulary`, `listCapabilities`, `listLibraries`, `generatedTypes`, `checkElements`, `open`, `packDraft`, `patchTemplate`, `diff`, `renderScenarios`, `setState`, `capturePreview`, `proposeInstall` and `proposePlacement`. A single-scenario render returns a tree of at most 256 KiB; an all-scenario render returns statuses with shared errors deduplicated. Capture returns at most `maxCaptureCells` cells (default 12, maximum 48), each with `scenario`, `width`, `theme`, `designSystem`, `errors`, `aria: string | null` and `png: Uint8Array`, with `layout: true` its `layout`, and with `media` its media point. `media` takes `{ textScale?: number[], forcedColors?: ("none"|"active")[], reducedMotion?: ("no-preference"|"reduce")[] }`: every requested value multiplies the cells, so the bound applies to the product. There are no output files or base64 conversions.

Authoring and the MCP tools request exception diagnostics for widget renders. Check
`LiveframeError.debug` for up to 1,000 characters of untrusted exception text. It can
contain render inputs. The `message` field uses a fixed summary for widget throws.

Both `createAuthoring()` and `AuthoringConfig` accept `limits?: RenderLimits`, for example `limits: { nodes: 20_000 }`. Optional `nodes`, `depth` and `bytes` fields must be positive safe integers; omitted fields default to 5,000 nodes, depth 64 and 1 MiB. Limits apply to the runner and host validation, including outcome scenarios and the bound preview session. Invalid limits throw `LiveframeFailure` with `invalid-document` at `/limits`; the CLI prints that error and exits 2. Raising tree limits does not raise the single-scenario tool's 256 KiB response bound or capture bounds.

Both also accept `libraries: readonly WidgetPackage[]`, the shared library packages the host supplies to drafts that import `liveframe:lib/<id>@<version>` ([Libraries](#libraries)); `listLibraries()` returns what was supplied, and `packDraft` refuses a `libraries` field.

The runner is required and remains owned by your host. This subpath loads neither the MCP SDK nor Playwright. Capture needs both your `preview(binding)` factory and an injected `CaptureBackend`; missing configuration returns `not-found`. The factory starts lazily on the first capture, is reused after success and retried after failure. `close()` waits for queued draft operations and closes the bound page. Draft methods share one queue; catalog reads stay concurrent. `exposeMeta` defaults to `false`, as in the CLI config.

`renderScenarios({ outcomes: true })` checks all five outcomes (six when the source declares `pending`) of each scenario with one `sourceOutcome` source. Add `scenario` to select a single seed, and optionally `state` or `context` to override its render inputs. Scenarios with no outcome source are checked once; two outcome sources in one scenario return `invalid-document` at `/scenarios/<index>`, so split the seeds. Invalid expansion returns errors before any scenario renders. Expanded renders use the injected runner without changing the page's current selection, state, intents or packed package. With `outcomes: true` the result is always scenario statuses.

These operations grant no store, dispatcher, resolver, installation, placement or approval authority. Keep authoring on your backend; neither reference runner is an isolation boundary.

## Install the optional peers

```sh
bun add -d @modelcontextprotocol/server   # the server itself
bun add @arnilo/liveframe-runner-quickjs  # the isolated runner the config below uses
bunx playwright install chromium          # only for capture_preview
```

Both are optional peers: `liveframe gen` works without either, and so do the
read-only tools. A missing MCP SDK prints how to install it and exits 1.

## Write the config module

The CLI imports the module you name and default-exports an `AuthoringConfig`.
`catalog` and `capabilities` are validated on start — a widget the agent writes
must use them, so they are checked once instead of on every tool call.

```ts
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";
import { capabilities, catalog, startApp } from "./host.ts";

const config: AuthoringConfig = {
  catalog,
  capabilities,
  // An isolated runner: draft code gets no host API. Use the same runner in production.
  runner: await quickjsRunner(),
  // Your app's own <Preview> page, bound to the server's session. The library ships no page.
  async preview(binding) {
    const app = await startApp(binding);
    return { url: app.url, close: () => app.stop() };
  },
};

export default config;
```

- `catalog` and `capabilities` are the documents your app installs, not a fixture.
- `runner` is the runner production uses. Preview and production must agree,
  so pass your own. A config needs either `runner` or `trustDrafts: true`: with
  neither, the server prints `invalid-document` at `/runner` naming both options
  and exits 2 before it starts any runner. The check accepts any runner, so it
  cannot tell an isolated one from one that runs drafts with the server's
  permissions: `workerRunner()` or `inProcessRunner()` passes it and does what
  `trustDrafts: true` does, without the startup warning. Pass one of those only
  for an agent you trust as you trust your own code (the demo host does, and says so).
- `trustDrafts: true`, with no `runner`, runs drafts in `workerRunner()` with the
  server's permissions. Only exactly `true` counts: `"true"` or `1` still exits 2.
  Set it only for an agent you trust as you trust your own code. `workerRunner()`
  needs the `Worker` global (Bun has it) and starts each render's `timeoutMs` (default 100 ms) once the worker is ready, with startup bounded separately by `startTimeoutMs` (default 5,000 ms).
- `draftRoot` optionally allows `pack_draft({ dir, entry? })` to read files from disk.
  It must name an existing directory; relative roots resolve from the server's
  working directory. Startup canonicalizes it and reports `invalid-document` at
  `/draftRoot` with exit 2 if invalid. Omit it to keep inline-only transport.
- `captureAllowHosts` lists the hosts a captured preview page may reach besides
  its own origin, for example `captureAllowHosts: ["cdn.example.com"]`. The
  default `[]` blocks every other request, so an agent's draft cannot use
  capture to reach your network. Invalid values report `invalid-document` at
  `/captureAllowHosts` and exit 2. The agent cannot change it.
- `urlHosts` is the deployment's URL host list, the one your host passes to
  `compileValidator`. Every draft is checked against it, so a draft that names a
  host your production host would refuse fails here as `invalid-prop`. Invalid
  values report `invalid-document` at `/urlHosts` and exit 2.
- `maxCaptureCells` sets the per-call capture bound: an integer from 1 to 48,
  default 12. For example, add `maxCaptureCells: 36` to the config above.
  Invalid values report `invalid-document` at `/maxCaptureCells` and exit 2.
  The same option on `createAuthoring()` throws `LiveframeFailure` at construction
  if invalid. The tool description advertises the configured bound.
  This bounds cell count, not response bytes: tall or dense pages can exceed a
  client's transport limit, so narrow axes or configure a lower bound as needed.
- `libraries` is the list of shared library packages the host supplies to drafts
  (see [Libraries](#libraries)). Omit it when no widget shares code.
- `exposeMeta` (default `false`) shows host `meta` to the agent: capability `meta`
  in `list_capabilities` and the manifest's `meta` in the `pack_draft` result.
  `meta` is the host's annotation, so an agent sees it only when you opt in; the
  manifest `description` is always shown.
- `loadPackage(ref)` optionally loads an installed package `{ id, version, hash }`
  for `open_package` and `diff_packages`. Your hook decides what this agent may
  read; the library verifies the returned package and checks its pin before using
  it. Without it, those operations return `not-offered`.
- `proposeInstall(pkg)` optionally receives a copy of the current packed draft
  from `propose_install` and returns `{ proposalId }` (1–256 characters).
- `proposePlacement({ package, slot, params })` optionally receives a validated
  placement proposal from `propose_placement` and returns `{ proposalId }`. When
  `package` matches the current draft, `params` is checked against `manifest.params`
  before your hook runs. Both proposal hooks are where your app persists proposals,
  runs `rebasePlacement` and `diffPlacement` against its store, and drives review
  and approval: the library installs, places and approves nothing. Without a hook,
  each operation returns `not-offered`, and a hook error or malformed id becomes a
  fixed `render-failed` message without leaking hook text.
- `preview(binding)` is called once, on the first capture (or never, if you never
  capture) — one promise is shared, so concurrent callers cannot bind twice, and a
  binding that fails is retried on the next call. It gets
  `{ session, package }`: `session` is the preview session, `package()` is
  the draft that last packed. Start your `<Preview>` page there, attach the
  session to it, and return `{ url, close }`. The URL is what `capture_preview`
  opens. `close()` runs on shutdown.

**Neither reference runner is a sandbox** ([security model](security.md)). `inProcessRunner()` and
`workerRunner()` run trusted code on your backend. For untrusted drafts, pass
an isolated runner as `config.runner` — and use the same one in production.
`@arnilo/liveframe-runner-quickjs`, in the config above, is one (Bun only; see
[choosing a runner](packages.md#choosing-a-runner)).

The server never picks it for you: changing the execution engine is your config, not a side
effect of what is installed. When the package is installed beside the config, the stderr line
below gains a second sentence naming this exact line. A runner you pass is yours to close;
the server closes only the `workerRunner()` it starts for `trustDrafts`.

The import ban is syntactic: a draft can still reach the file system, the network
and `Bun.spawn` through what it is allowed to import. That is why the server will
not choose `workerRunner()` for you. With `trustDrafts: true` and no `runner`, it
says what you chose on stderr once at startup:

```
liveframe mcp: trustDrafts is true and no runner is configured, so drafts run in workerRunner() with this process's permissions. Give an untrusted agent an isolated runner (config.runner).
```

`createAuthoring()` has no such default: its `runner` is required, and a host that
passes `workerRunner()` or `inProcessRunner()` there has chosen to run drafts with
its own permissions.

With `@arnilo/liveframe-runner-quickjs` resolvable from the config module, the startup line and
the exit-2 error both end with this second sentence (the first is unchanged):

```
@arnilo/liveframe-runner-quickjs is installed: set `runner: await quickjsRunner()` in the config (import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs").
```

`open_package`, `pack_draft`, `patch_template`, `diff_packages`, `set_state`, `render_scenarios`, `capture_preview`, `propose_install` and `propose_placement` run one at a time, in the
order they arrived, because they share the session and the bound page — so a
capture always shows the draft that packed before it, even if another call is
queued behind. The catalog reads stay concurrent.

The config module runs as host code, in the server's process, before any tool is
registered. Log to stderr only: stdout carries the protocol.

## Preview against live data

Set `resolvePreviewSource: ({ source, params }) => readOnly.resolve(source, params, reviewer)`
on the host config, then pass `live: true` to `render_scenarios` or `capture_preview`.
The resolver supplies validated replacement data for the selected scenario's declared
sources. A live request without the hook returns `not-offered` at `/live`. Live renders
cannot also expand fixture outcomes with `outcomes: true`. Live capture forwards
the flag while the bound page renders. The host controls what the agent can read
through the [live preview access policy](security.md#read-only-live-preview).

## Libraries

A widget may import shared components from a library package as
`import { TaskCard } from "liveframe:lib/<id>@<version>"` ([sharing
components](packages.md#share-components-between-widgets)). In an authoring session the
host decides which libraries exist: put the packages in the config.

```ts
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";
import { capabilities, catalog, loadLibraries } from "./host.ts";

export default {
  catalog,
  capabilities,
  runner: await quickjsRunner(),
  // Packages your host already stores and verifies, for example every library its widgets pin.
  libraries: await loadLibraries(),
} satisfies AuthoringConfig;
```

- The agent cannot add, change or remove a library. No tool installs, uploads or names
  one, and `pack_draft` refuses a `libraries` argument (`invalid-document` at `/libraries`).
- `list_libraries` shows the agent each library's `id`, `version`, `hash`, `exports` and
  import `specifier`, so it does not guess. It returns an empty list when the host supplied none.
- `pack_draft`, `render_scenarios` and `capture_preview` resolve a draft's imports from this
  list through the same loader the host uses, on `inProcessRunner`, `workerRunner` and
  `quickjsRunner`. A package that is not in the list fails `pack_draft` with `not-found` and
  the message "the host did not supply this library to this session"; the fix is the config,
  not a tool argument. A library whose content no longer matches its hash is `hash-mismatch`.
- Startup checks that every entry is a library-shaped package and that two entries do not
  share one `id@version`; an invalid list prints the `LiveframeError`s and exits 2.
- A template library works the same way: a template draft uses its exported components as
  `$use: "<id>/<Component>"` ([template libraries](packages.md#share-template-components-between-widgets)),
  and `pack_draft` pins it. Its `specifier` is the code import form; a template does not use it.
- A draft that packed against these libraries pins their hashes. To publish it, the host
  installs the same libraries before the widget; the demo host does it with `POST /widgets`
  ([the demo agent](demo-agent.md)).

## The tools

`tools/list` holds exactly fifteen tools. Each returns JSON in one text block
(images excepted), and `isError: true` for a rejected call.

Every tool advertises a self-contained `outputSchema`. Successful results add
`structuredContent` equal to the JSON value in the first text block; all existing
text blocks remain byte-identical. On protocol `2025-11-25`, the SDK wraps
non-object-root schemas and structured values as `{ result: value }`:
`list_primitives`, `list_libraries`, `render_scenarios` (including its single-tree
branch) and `capture_preview`. Object-root results stay unwrapped. The `2026-07-28` codec
returns values directly. Rejected calls keep their error text and `isError: true`
and omit `structuredContent`.

| Tool | Arguments | Result |
|---|---|---|
| `list_primitives` | `{ kinds? }` | Every definition in full, or the named kinds |
| `list_vocabulary` | — | `{ catalogId, vocabulary }`: the id a manifest must name, then colours, surfaces, typography, tones and the `space`/`radius`/`size`/`bp` names |
| `list_capabilities` | — | Each source's params and result schema, each action's args schema, and the declared `resources` (capability `meta` only with `exposeMeta`) |
| `list_libraries` | — | Each library the host supplied: `{ id, version, hash, exports, specifier, description? }`; empty when the host supplied none |
| `generated_types` | `{ module?, manifest?, local?, bound?, index?, kinds?, strict?, depth? }` | `{ note, types }`: byte-identical `liveframe gen` output for `"types"` (default), `"implementations"` (`--implementations`), `"elementsSchema"` (`--elements-schema`; `local`, the object schema the host passes to `ephemeralManifest`, gives `--local` and adds `when`, `bind` and the local intents; `strict: true` and optional `depth` 1..12 emit the strict structured-output form) `"templateSchema"` (`--template-schema`; `manifest` adds the draft's own paths, state keys and actions; `strict: true` and optional `depth` 1..12 emit the strict structured-output form) or `"digest"` (`--digest`, from the server's catalog and capabilities; `local` adds the expression grammar over those keys; `index: true` emits a short one-line-per-kind index with no per-kind prop detail, and `kinds` emits full per-kind detail only for the named kinds plus any resources they reference; `index` and `kinds` cannot be combined), a Markdown description to hand an agent that writes element JSON. With `"templateSchema"` or `"digest"`, `bound: true` and the ephemeral `manifest` give the data-bound surface form (`--bound`): one node over the manifest's `data` paths, never a value |
| `check_elements` | `{ elements, actions?, state?, local?, initialLocal?, navigate?, sources?, data?, strict? }` | `{ nodes }` for the checked document |
| `open_package` | `{ id, version, hash }` | The verified reference, manifest, scenarios and either the template or code source availability |
| `pack_draft` | `{ files, entry, manifest, scenarios }`, `{ template, manifest, scenarios }` or `{ dir, entry? }` | `{ hash, id, version, description?, scenarios }` (plus `meta` with `exposeMeta`) |
| `patch_template` | `{ operations }` | Same summary as `pack_draft` |
| `diff_packages` | `{ a, b, capture? }` | Manifest delta (`classifyPackageChange`), per-scenario tree patches (at most 256 KiB each) or `only`/`errors` entries, and optional capture pair counting both sides against `maxCaptureCells` |
| `render_scenarios` | `{ scenario?, state?, context?, outcomes?, live? }` | One scenario's tree (at most 256 KiB), or scenario statuses and each distinct error once; `outcomes: true` expands source outcomes and always returns statuses |
| `set_state` | `{ origin: { nodeId, event }, value? }` | Applies an offered state event and returns its new tree (at most 256 KiB); refuses actions |
| `capture_preview` | `{ scenarios?, widths?, themes?, designSystems?, layout?, media?, local?, live? }` | Each cell's coordinates, errors, accessibility snapshot and PNG, plus its box layout with `layout: true` and its media point with `media`; default 12 cells, configurable up to 48 |
| `propose_install` | — | `{ proposalId, package }`: hands the current packed draft to `proposeInstall` and returns the app's opaque proposal id and package reference (`not-offered` without the hook) |
| `propose_placement` | `{ package, slot, params }` | `{ proposalId }`: validates the placement input (and `params` against `manifest.params` when `package` matches the current draft) and hands it to `proposePlacement` (`not-offered` without the hook) |

The structured values follow the Result column: `list_primitives` is a definition
array, `list_libraries` is an array of library summaries, `list_vocabulary` is `{ catalogId, vocabulary }`, `list_capabilities` is the
capabilities document, `generated_types` is `{ note, types }`, `check_elements` is `{ nodes }`,
`open_package` is the opened draft without linked code, and both `pack_draft` and `patch_template`
return the draft summary. `diff_packages` returns `{ a, b, manifest, scenarios, captures? }`,
where `captures` (when requested) carries `{ a, b }` cell-metadata arrays and the accessibility text
and PNG blocks for side `a` then side `b` stay in `content`. `render_scenarios` is a UI tree or a scenario-status array;
`set_state` is a UI tree. Capture's structured value is only the cell-metadata
array (`scenario`, `width`, `theme`, `designSystem`, `errors`, and `layout` when requested); accessibility text
and PNG image blocks stay in `content`. `propose_install` returns `{ proposalId, package }` and `propose_placement` returns `{ proposalId }`. `exposeMeta` governs both text and
structured results.

Each tool advertises a display title and four behavior hints:

| Tool | Title | readOnlyHint | destructiveHint | idempotentHint | openWorldHint |
| --- | --- | --- | --- | --- | --- |
| `list_primitives` | List primitives | true | false | true | false |
| `list_vocabulary` | List vocabulary | true | false | true | false |
| `list_capabilities` | List capabilities | true | false | true | false |
| `list_libraries` | List libraries | true | false | true | false |
| `generated_types` | Generate catalog module | true | false | true | false |
| `check_elements` | Check elements | true | false | true | false |
| `open_package` | Open package | true | false | true | true |
| `pack_draft` | Pack draft | false | false | true | false |
| `patch_template` | Patch template | false | false | false | false |
| `diff_packages` | Diff packages | true | false | true | true |
| `render_scenarios` | Render scenarios | false | false | true | true |
| `capture_preview` | Capture preview | true | false | true | true |
| `propose_install` | Propose install | false | false | false | true |
| `propose_placement` | Propose placement | false | false | false | true |
| `set_state` | Apply offered state event | false | false | false | true |

Annotations describe tool behavior. Proposal tools set `openWorldHint: true`
because they call the host's proposal flow. Opening and diffing packages set it
because they call the host's package loader. Scenario rendering, capture and
state updates also set it because live preview can call the host's source resolver.
The host's runner, hooks and capture backend retain their own authority. Packing replaces
the in-memory draft, and rendering changes the current selection. Idempotence means
repeating the same logical operation without intervening changes, not identical
revisions or screenshot bytes. `set_state` is conservative because rendering may
change the offered event.

Call `check_elements` before packing a draft to get feedback on element JSON.
For example, `{"elements":{"kind":"text","props":{"text":"Ready"}}}` returns
`{"nodes":1}` with the proof catalog. Supply `local` and `initialLocal` together.
Set `strict: true` to normalize a strict node table first. Validation errors such
as `/props/text` refer to the normalized document.

Supplying `sources` selects the bound form, even when the map is empty. Without
`data`, the count excludes conditional and repeated subtrees. Add sample `data`
by source alias to check the expansion and count the resulting nodes. The tool
checks declarations against the host capabilities without fetching data, running
a draft or changing the selected render.

`generated_types` keeps the generated content in `types` for every module; its
`note` names the file to save (`ui.gen.ts`, `ui.definitions.gen.ts`,
`elements.schema.json` or `template.schema.json`). Omitting `module` preserves the original response.
An unknown selector returns `invalid-document` at `/module`, with all four
accepted values in `expected`. In-process callers use
`authoring.generatedTypes({ module: "implementations" })`, or omit the argument
for the typed components.

After `render_scenarios({ scenario: "ready" })`, call
`set_state({ origin: { nodeId, event }, value? })` using the node id and event
from that tree. In process, use `authoring.setState()` with the same input.
The server fills the current surface and revision, preserves literal intent
values and otherwise fills the event value, then checks the offered intent. The
preview holds no browser local state, so for an event that reads `fromLocal`,
`value` stands for the value of that local key.
Unknown nodes/events fail at `/origin/nodeId` or `/origin/event`; invalid values
keep the intent validation error. Missing origin is `invalid-document`; actions
are `invalid-prop` at `/origin/event` and never enter the intent log. With no
current single-scenario render, it returns `not-found` and asks you to call
`render_scenarios` with a scenario first. Checks and outcome expansion preserve
the selection; successful repacking clears it, failed packing retains it.
The operation shares the draft queue and returns one tree capped at 256 KiB.
For page snapshots, call `session.render({ scenario, preserveState: true })`
so the same scenario retains changed state/context through reload and capture.
Explicit overrides win; choosing a different scenario starts from its initial state.

To open an installed package, supply `async loadPackage(ref)` in the MCP config or
`createAuthoring` options. Check the agent's access before returning
`{ package, files?, entry? }`. Return `undefined` for a missing package. Without this hook,
`open_package` and `authoring.open(ref)` return `not-offered`.
Use the manifest id and semantic version (up to 64 characters each) and the exact
`sha256-` hash. A successful open replaces the session draft and clears its render
and intent log. It writes nothing to the host. A failed open leaves the draft intact.

For `kind: "template"`, edit the returned `template`. For `kind: "code"`, the result
includes `files` and `entry` only when repacking reproduces the hash. Otherwise
`sourcesAvailable` is false and you can still render the package. Only supply
files the agent may read. The hash covers linked output, so it cannot authenticate
comments or unused files. Manifest `meta` stays hidden unless `exposeMeta: true`.

Use `patch_template` or `authoring.patchTemplate({ operations })` after opening or packing a template. See [structural edits](templates.md#structural-edits) for examples. A missing draft returns `not-found` and a code draft returns `invalid-document`. A failed edit preserves the current render. After success, render again before calling `set_state`.

Use `diff_packages` or `authoring.diff({ a, b, capture? })` to compare two versions of one widget without replacing the current draft, selection or intent log. Each side is `"draft"` or a `{ id, version, hash }` reference verified through `loadPackage` (`not-offered` at `/a` or `/b` without the hook). `manifest` is the exact `classifyPackageChange` report; `scenarios` holds one `diffTrees` patch (at most 256 KiB) per shared scenario, `{ scenario, only: "a" | "b" }` for added or removed scenarios, and `{ scenario, errors: { a?, b? } }` when a side fails while letting other scenarios compare. Optional `capture` captures shared scenarios on isolated preview sessions for `a` then `b`, counting both sides together against `maxCaptureCells` (`2 × cellsPerSide <= maxCaptureCells`, refused before any cell is captured) and labelling MCP blocks `a: <scenario> @<width>px` and `b: <scenario> @<width>px`. Authoring holds no store, so `diffPlacement` and `rebasePlacement` stay in your app's own proposal or upgrade hooks against your store.

For inline drafts, `pack_draft` and `authoring.packDraft()` accept up to 64 source
files and 1 MiB (1,048,576 bytes) of UTF-8 source text in total. The manifest,
scenarios and template share a separate 1 MiB budget measured as compact UTF-8
JSON, with up to 512 nested containers per document. A draft that exceeds a bound
returns `limit-exceeded` before manifest validation or transpilation. The error
points to `/files` or the document that crossed its bound.

With `draftRoot: "./widgets"` in the CLI config, call:

```json
{ "name": "pack_draft", "arguments": { "dir": "hello", "entry": "entry.tsx" } }
```

`entry` defaults to `entry.tsx`. The reader loads top-level `.ts`/`.tsx` sources,
`manifest.json` and `scenarios.json`, then uses the same packer, with the
same hash for the same input. It ignores other files and does not recurse or run
code. It accepts at most 128 source files and 1048576 aggregate bytes including
the JSON documents; this read limit is separate from the packer's emitted-code
limit. Reads stay in arrival order with rendering and capture.

`dir` must be a non-empty relative path without `..` segments. Both the directory
and every selected file must resolve beneath the configured root, so escaping
symlinks are refused. Selected files must be regular files with exactly one link,
so a hard link to a file outside the root is refused too. Each file is opened once
without following a final symlink, checked on that open handle against the path that
passed containment (same device and inode), and read from the handle. Do not combine `dir`
with `files`, `manifest` or `scenarios`. Reader errors point to `/dir`:
`invalid-document` for those invalid inputs or malformed JSON, `not-found` for a
missing root configuration, directory, required JSON file or entry, and
`limit-exceeded` for read limits. Once read, document errors retain pointers such
as `/manifest/id`. Error messages name the directory and file relative to the root
(`draft file "manifest.json" in "widget" not found`); they never carry an absolute path,
so the agent learns nothing about the host's layout.

**Trust model.** `draftRoot` should be writable only by the agent and the host. A
file swapped for a symlink or another file between the containment check and the
read is refused, because the reader checks and reads the same open handle. A
directory higher in the path swapped during the read is not covered, so the reader
is still not a sandbox against a local process replacing files concurrently. Do not
point it at a directory other users or services can write to. `/authoring` continues to accept
inline drafts only.

`pack_draft` takes the same inline input as `session.update()`: source files and an
`entry`, or a [template widget](templates.md) (`template`, which is data and never
executed). A `dir` that holds `template.json` is a template draft and takes no source
files or `entry`. Errors inside a template are rooted at `/template`. A failed pack returns
the errors and keeps the previous package, so the agent can fix a draft without
losing the page it was looking at.

`list_vocabulary` answers with the catalog id as well as the vocabulary, because
a manifest's `catalogId` must match the running catalog exactly and there is no
other way to learn it:

```json
{ "catalogId": "proof.ui@1", "vocabulary": { "space": ["space.0", "space.1"], "radius": ["radius.0"] } }
```

```json
[{ "kind": "catalog-mismatch", "pointer": "/manifest/catalogId", "message": "Catalog does not match" }]
```

`render_scenarios` without a `scenario` renders every scenario and reports each
one's node count; with one, it returns the tree or the errors:

```json
[{ "scenario": "ready", "ok": true, "nodes": 679 }, { "scenario": "empty", "ok": true, "nodes": 10 }]
```

Set `outcomes: true` to check `ok`, `unauthorized`, `unavailable`, `stale`,
`failed` and, when the source declares it, `pending` for each selected scenario's
single `sourceOutcome` source. Add
`scenario` to select one seed; the result still contains statuses, never a tree.
Scenarios with no outcome source render once; more than one returns
`invalid-document` at `/scenarios/<index>`. A non-boolean `outcomes` returns
`invalid-document` at `/outcomes`. This matches `renderScenarios({ outcomes: true })`
above and preserves the preview selection and state.

The same error often hits every scenario, so the all-scenarios form reports each
distinct `kind`/`pointer`/`message`/`expected` once and lists the scenarios that share it,
instead of repeating the array per scenario:

```json
[{ "ok": false, "kind": "undeclared-action", "pointer": "/root/inline/One/events/onPress/name",
   "message": "Expected an action in the manifest: decisions.review",
   "expected": "an action in the manifest: decisions.review", "scenarios": ["ready", "empty"] }]
```

One scenario's tree is capped at 256 KiB (262144 bytes of JSON). Past that the
call is `limit-exceeded` at `/scenario`, with the actual size in the message and
the limit in `expected`, rather than a truncated block: split the widget into
smaller ones, or render one scenario at a time.

Render errors carry a `pointer` into the tree and often an `expected` string that
names the allowed values, which is usually enough to fix the draft without
another tool call:

```json
{ "kind": "invalid-prop", "pointer": "/root/inline/style/gap", "nodeId": "root/inline",
  "message": "Expected one of: space.0, space.1, space.2, space.3",
  "expected": "one of: space.0, space.1, space.2, space.3" }
```

`AuthoringConfig.capture?: CaptureBackend` lets a host inject a capture engine
from `@arnilo/liveframe/preview/capture`; omitted, the CLI lazily uses Playwright.
A backend may return no accessibility snapshot; the tool then returns empty
snapshot text alongside its PNG. Captures use the returned bytes directly,
without temporary files. Untagged backend errors become `render-failed`.

Pass `local: { menuOpen: true }` to `capture_preview` to open a local-bound
overlay in each cell. The object must match the packed manifest's local
keys and fit in 16 KiB of JSON. Invalid values fail before the browser
opens. Controlled pages reject the option. No action is sent.

`capture_preview` captures every declared cell unless an argument narrows an
axis, at most `maxCaptureCells` cells per call (default 12, maximum 48). The first block lists the cells, then each
cell's accessibility snapshot and its PNG as an image block:

```json
[{ "scenario": "loading", "width": 360, "theme": "certified@1.0.0", "designSystem": "rack@1.0.0", "errors": [] }]
```

Pass `layout: true` to also get each cell's box layout in that metadata, so a
layout fix is checked by numbers rather than image height:

```json
{ "scenario": "ready", "width": 360, "theme": "certified@1.0.0", "designSystem": "rack@1.0.0", "errors": [],
  "layout": { "width": 360, "height": 96, "overflowX": false, "overflowing": [],
              "nodes": [{ "id": "n1", "x": 0, "y": 0, "width": 360, "height": 40 }] } }
```

Boxes are integer CSS pixels relative to the cell; a node's box is the union of
its children, a node with no box has zero width and height, and `overflowing`
lists the ids that cross the cell's right edge. Inline buttons share one `y`; a
stack's `y` increases. `layout` is `null` when the capture backend cannot
measure. See [the preview guide](preview.md#measure-layout-not-pixels).

Pass `media` to capture accessibility variants; each requested value adds cells and
each cell reports the point it was captured at:

```json
{ "scenario": "ready", "width": 360, "theme": "certified@1.0.0", "designSystem": "rack@1.0.0", "errors": [],
  "media": { "textScale": 2, "forcedColors": "active" } }
```

`textScale` resizes the root font (WCAG 1.4.4), `forcedColors` and
`reducedMotion` emulate those media features. `maxCaptureCells` bounds the
product, so ask for fewer axes at once when a bound refuses the call. See
[the preview guide](preview.md#capture-media-variants).

Its failures are typed too, so an agent can tell a typo from a limit:

| Kind | When |
|---|---|
| `unknown-name` | An axis value the page does not declare, or a `media` value outside its set (at `/media/<axis>`); the message lists what it does |
| `limit-exceeded` | More than `maxCaptureCells` cells; refused before any screenshot, naming the bound, config field and every axis you can narrow. A `layout` record over 262144 bytes also fails here, at `/layout`, naming the cell |
| `not-found` | Capturing before opening or packing a draft, no `preview()` in the config, an unreachable page or one that never became ready, Playwright or Chromium missing (with the install command; these messages are fixed and carry no Playwright text, host path or URL), or a media request on a backend without `emulate` (at `/media`) |
| `render-failed` | Any other backend failure, such as a file-system failure while writing cells. The message is the fixed `The capture backend failed` and carries none of the backend's text |

Laws 1 and 4 hold on this path too: the page gets trees, never draft code, and
nothing is dispatched.

## Register the server

The config module is the argument; the command is `liveframe`. Most clients take
a command and its arguments:

```json
{
  "mcpServers": {
    "liveframe": { "command": "bunx", "args": ["liveframe", "mcp", "./mcp.config.ts"] }
  }
}
```

That is `.mcp.json` for Claude Code, `mcpServers` in a Claude Desktop config, and
the same shape for other clients; consult your client's docs for the file it
reads. Use an absolute path if the client's working directory is not your app's.
The server speaks stdio, so it must be started by the client, once per session.

## Errors and exit codes

A rejected tool call is `isError: true`, with one shape for every tool: a JSON
array of `LiveframeError`s in one text block (`kind`, `pointer`, `message`, and
`expected`/`nodeId` when known). Pointers are rooted at the document you edit,
not at the tool arguments, so `/manifest/id` is where the fix goes even though
the manifest arrived as an argument:

```json
[{ "kind": "invalid-document", "pointer": "/manifest/id", "message": "Expected a string matching ^[a-z][a-zA-Z0-9.-]*$" }]
```

`pack_draft` and `render_scenarios` declare a permissive top-level object on
purpose — a description per argument and the published
schemas in `$defs` for reference — so that a malformed nested document reaches
the handler and comes back as these errors instead of the MCP layer's bare
string. The cost is that `tools/list` does not machine-validate a draft's
nested fields; read `$defs` for the shapes. Each required `pack_draft` property
says "Required" in its description. Missing keys return `invalid-document` at
`/files`, `/entry`, `/manifest` or `/scenarios`, with every missing key reported; `files`
or `entry` beside `template` is `invalid-document` at that key.
Omitted arguments behave as an empty object. Non-object `arguments` (null,
arrays, strings or numbers) are protocol errors rejected before the handler.

A render or pack failure looks the same:

```json
[{ "kind": "undeclared-action", "pointer": "/root/inline/One/events/onPress/name",
   "message": "Expected an action in the manifest: decisions.review",
   "expected": "an action in the manifest: decisions.review", "nodeId": "root/inline/One" }]
```

The kinds you will see: `catalog-mismatch`, `transpile-failed`,
`invalid-document`, `invalid-prop`, `undeclared-action`, `unknown-component`,
`unknown-name`, `not-found`, `limit-exceeded`.

| Exit | When |
|---|---|
| 0 | stdin closed, or `SIGTERM`/`SIGINT` — the config's `preview` is closed first |
| 1 | the MCP SDK is missing (the message says how to install it) or the command line is wrong |
| 2 | the config module failed to load, or `catalog`/`capabilities` failed validation; the errors are on stderr and stdout stays empty |

Stdout carries only protocol messages, so a config that logs there breaks the
connection before the first tool call.

# Fresh-agent acceptance on the 0.5.0 paths

Date 2026-12-21, checkout `b9ec40b` plus this task's acceptance-script changes. The host was built outside the repository from the four packed archives, exactly as published by the archive step:

```sh
timeout 900 bun scripts/agent-acceptance/prepare.ts --out /tmp/lf-056-t7-clean
cd /tmp/lf-056-t7-clean/host && bun server.ts    # http://127.0.0.1:3300
```

One fresh agent, with no inherited conversation and no access to the Liveframe repository, worked only inside that host directory from the installed packages' READMEs and `docs/`, the host files, `liveframe mcp`, and the host's scripts (`mcp-session.ts`, `digest-run.ts`, `install-widget.ts`). It used Claude Code 2.1.353 with model `claude-sonnet-5-5`, a new non-persisted print session, no setting sources and no MCP servers beyond the supplied stdio sessions (`--strict-mcp-config --setting-sources "" --permission-mode bypass` semantics via `--dangerously-skip-permissions`). The raw stream transcript is local-only at `evidence/056-agent-acceptance/claude-stream.jsonl` (git-ignored); the agent's calls, captures, scripts and result stayed in the host's `agent/` directory. No existing host file was edited.

| Path | LF items | Result |
| --- | --- | --- |
| 1. Installed template, patch, diff and proposals | LF-57, LF-56 | Pass |
| 2. Bound streaming and repair | LF-54, LF-58, LF-59 | Pass |
| 3. Authored widget and live preview | LF-37, LF-44, LF-43, LF-46, LF-47, LF-61 | Pass, with findings F1 and F2 |
| 4. Layouts, replacement, upgrade and rollback | LF-52, LF-55, LF-56 | Pass |

No LF item in these paths was declined by Task 1, so no step was dropped. LF-43's declined "larger events" is not part of these paths; the selection carry is.

## 1. Installed template, patch, diff and proposals

**Bare host (`mcp.bare.config.ts`).** The agent called `open_package` with `installed/status-card/ref.json`, `propose_install`, and `propose_placement` with a valid package reference. Each returned `isError: true` with `not-offered` at `/` and the fixed message for the missing hook (`loadPackage`, `proposeInstall`, `proposePlacement`).

**Hooked host (`mcp.config.ts`).** One stdio session ran:

| Call | Arguments / outcome |
| --- | --- |
| `open_package` | `{ id: "acceptance.status-card", version: "1.0.0", hash: "sha256-631758c8…" }` → template, manifest, scenarios, hash |
| `patch_template` | one structural `set` at `/root/children/1/props/text`: "Waiting for assignment" → "Assigned to on-call"; new hash `sha256-9a70dfd5…`, same version 1.0.0 |
| `diff_packages` | `a` installed reference, `b: "draft"`, `capture: { widths: [360] }` → manifest delta: privilege/contract empty or `none`, `content.code: true` only; tree delta: scenario `ready` one `set` op on `root/summary` (`props.text`), base 1 → revision 2; capture pair: three 360px cells per side (light, dark, high-contrast), every `errors: []`, a-side "Waiting for assignment", b-side "Assigned to on-call" |
| `propose_install` | `prop-install-1`, package `acceptance.status-card@1.0.0` with patched hash `sha256-9a70dfd5…` |
| `propose_placement` | `$LAST_PROPOSED_PACKAGE`, slot `main`, params `{ title: "Incident queue" }` → `prop-placement-2` |

`pack_draft` was never called and the whole template was never sent; `proposals.jsonl` holds the two hook records. The host files and store were not changed by the proposals.

## 2. Bound streaming and repair

The agent read `generated_types({ module: "digest", kinds: ["stack","heading","table","tableRow","tableCell","text"] })` and the bound forms with `stream/ephemeral.manifest.json` (`digest` with `bound: true`, `index: true`, and `templateSchema` with `bound: true`). The bound digest carries the declared source shape (`data.tasks`: `{ id, title }[≤50]`), never a row.

Streaming `stream/bad-bound.json` with `bun digest-run.ts stream stream/bad-bound.json --chunk 64` reported at chunk offset **1792** (the chunk that closed `root/table/t1/owner/owner-text`):

- `invalid-prop` at `/children/1/children/0/children/2/children/0/props/text`: `Expected the required property "text"`.
- `invalid-prop` at `/children/1/children/0/children/2/children/0/props/label`: `Expected a declared property (one of: text)`.
- `invalid-children` on `root/table`: `Expected at least 1 tableRow children`.

The agent changed that node's `props.label` to `props.text` (keeping `{ "$path": "task.id" }`), saved the fixed document, and verified it with MCP `check_elements` and `sources` from the manifest: `{ nodes: 3 }` without sample data; `{ nodes: 17 }` with sample data `{ tasks: [t1, t2] }` it supplied. Streaming the fixed document returned `ok: true`, 2 draws, 87 nodes and the host's twelve rows (`Review the release notes`, `Reply to the design thread`, …) in its texts. The document contains only `$each` and `$path` expressions; the host's `demo.tasks` resolver supplied the rows after the document was written.

## 3. Authored widget and live preview

The agent wrote template widget `acceptance.task-archive@1.0.0` (draft JSON under its local `agent/live-widget.json`) after `list_vocabulary`, `list_capabilities`, `list_primitives`, digest by kinds, and `templateSchema`:

- `dataTable` reads `data.tasks.rows`, the handle from source `tasks.log`; its `onSelection` writes local `picked` using the selection schema (`include|exclude`, unique keys ≤ 32 chars, ≤ 16 items matching `tasks.archive`).
- The Archive button offers `tasks.archive` with `args: {}` and `fromLocal: { rows: "picked" }`, and a `mod+shift+a` keyboard shortcut.
- A `stack` offers `onReorder` bound to `setState lastMove` (`{ before, moved }`).
- Column widths are the catalog's declared `dataTable` view state; nothing is declared in the widget. The capture's accessibility snapshot shows the column resizer sliders.

Calls: `pack_draft` succeeded on the first try; `render_scenarios` fixture and `render_scenarios({ live: true })` succeeded (7 nodes); the live render replaced the fixture handle `fixture-token` with the host-issued `{"$handle":"log.<uuid>","of":"tasks.log"}`; `capture_preview({ scenarios, widths: [768], live: true, layout: true })` returned three cells with `errors: []`, no horizontal overflow, 4-node layout boxes and the grid. The host `GET /debug/log` before and after was byte-identical: `{"dispatchCalls":[],"runnerCalls":[],"events":[]}`. No action was dispatched.

**Finding F2:** the preview page supplies no resource reader to `<Preview>`, so the live table shows "Rows could not be loaded", a disabled Select All checkbox and an empty table body. `live: true` proves the live handle is issued and validated, but not that handle-backed rows are drawn in a preview capture. `docs/preview.md` does not mention resources.

## 4. Layouts, replacement, upgrade and rollback

The agent wrote its scripts under local `agent/path4/` and used the host's HTTP routes and browser page:

- Installed `widgets/hello`, `widgets/layout-stacked` and `widgets/layout-columns` (201 each). Placed `page` (slot `page`, layout-stacked 1.0.0), `top` (`home.top`), `main` (`home.main`) and `side` (`home.side`).
- Opened `http://127.0.0.1:3300/?layout=page` in Playwright Chromium: headings in order `Hello, Top`, `Hello, Main`, `Hello, Side`; pressed `main`'s Press once; count `Pressed 1 times`.
- `PUT /placements/page` to layout-columns 1.0.0 returned 200; after reload with the same server and bundle the headings read `Hello, Top`, `Hello, Side`, `Hello, Main`, and `main` still read `Pressed 1 times` (state survived the layout move).
- Installed hello 1.1.0 from the hello draft with only `manifest.version` bumped (201). `POST /placements/main/upgrade { version: "1.1.0" }` returned `change` (classifyPackageChange: empty privilege, all contract levels `none`, `migrateState: "absent"`, all content flags false), `fits: true` and the rebased placement at 1.1.0. `approve: true` returned `written: true`; the stored record has `revision: 1` and the replaced record is in `.data/history/main/0.json`.
- The rollback script using installed `fileStore`: `placementHistory("main")` returned the 1.0.0 record; `putPlacementIf({ ...earlier, revision: 2 }, 1)` returned `true`. `GET /surfaces/main` then read revision 4, widget `hello@1.0.0` and `Pressed 1 times`; `.data/states/main.json` was byte-identical (same sha256 and text).

The final `/debug/log` still has `dispatchCalls: []`; only the button's `setState` ran. No MCP tool or authoring hook installed, placed, approved or dispatched anything.

## Findings for Task 10's readiness review

1. **F1, LF-54/LF-59 capability and doc gap: `generated_types` digest drops `bound` when `kinds` is set.** `{ module: "digest", bound: true, manifest, kinds: [...] }` returned a result byte-identical to the unbound per-kind digest (note "Per-kind catalog digest"); no data paths/expressions appear. Only the whole digest or `index: true` includes the bound directives. The docs say `bound` gives the data-bound form, and `index`/`kinds` are mutually exclusive, but are silent about combining `kinds` with `bound`. The agent used the unbound kind digest and the bound digest separately.
2. **F2, LF-37/LF-61 capability and doc gap: the preview page cannot load collection pages.** See path 3 above. `preview-client.tsx` passes no `resources` fetcher to `<Preview>`; live preview substitutes a real handle but cannot read its rows, and `docs/preview.md` does not say so.
3. **F3, LF-57/LF-56 doc gap: a structural patch keeps the manifest version.** `patch_template` changes the hash while leaving `version` at 1.0.0; installing the proposed package under the same `(id, version)` is a `version-conflict`. No tool edits the manifest version, and the docs do not say to bump it before proposing.
4. **F4, LF-57/LF-56 doc gap: a template `action` event requires `args` even when `fromLocal` fills every argument.** `pack_draft` fails at `/events/.../args` without `"args": {}`; the TSX example with `action(..., {...}, { fromLocal })` hides the template rule.
5. **F5, host capability shape: `tasks.archive`'s `rows` is the selection itself, not a handle plus a separate selection.** The acceptance host's `tasks.archive` capability takes `{ rows: selection }`; the SDK's Audit example uses a different baseline (`rows` handle plus `selection`). The agent matched `fromLocal: { rows: "picked" }` to the host's `list_capabilities`; this is a host/documentation mismatch, not a library defect.
6. **F6, docs: capture axes are the host page's declared widths.** A requested width of 480 failed with `unknown-name` and the message lists 360, 768. The docs can only be learned from the error; no tool lists the declared widths before a capture (already plan 049 F8).
7. **F7, host report observation: the upgrade answer has no revision.** `POST /placements/:id/upgrade` with `approve: true` returns `written: true` and the rebased placement without its stored revision; the revision is `expected + 1` (read from `.data/placements/main.json`, `revision: 1`). The first `PUT /placements/:id` writes an unrevisioned record and leaves no history until `putPlacementIf`.
8. **F8, bound check count.** `check_elements` with `sources` and no `data` reports guaranteed nodes (`{ nodes: 3 }`); with sample data the actual expansion is 17, and the corrected streamed tree has 87 nodes. This is the documented behavior, noted so the acceptance count is not mistaken for the rendered size.
9. **F9, `demo.tasks` has no `owner`.** The acceptance fixture's owner cell has only `id` and `title` to show; the fixed document uses `task.id` there. `tasks.log` and `tasks.page` carry `owner`.
10. **F10, local selection bounds follow the action, not the table.** The table carries up to 256 keys of ≤128 chars, while `tasks.archive` takes ≤16 keys of ≤32 chars; the widget's declared local selection matches the action. The docs do not say what a larger table selection does when sent to a narrower action.

## Evidence hygiene and checks

- No API key, token or account name is in the committed evidence; the host used no API keys, and the report and this record were scanned for key prefixes. Raw transcripts and captures remain local under the git-ignored `/evidence/` tree.
- The host's `/debug/log` ends with `dispatchCalls: []`; no action was dispatched on any path. MCP tools and authoring hooks only proposed (path 1) and read; no tool installed, placed or approved. Path 4's installs, placement writes, upgrade and rollback used the host's own app routes and store, as LF-52/LF-55 require.
- Scripts changed for this task stay plan 055's harness unchanged and extend `scripts/agent-acceptance/prepare.ts`, `mcp-session.ts`, `digest-run.ts` plus fixtures. No library source or docs changed.

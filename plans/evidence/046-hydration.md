# Single-draw hydration (plan 046 Task 8, LF-39)

A hydrating `<Surface>` draws each implementation once, as the server did. After mount, only implementations
declared with `implement(definition, Component, { portal: true })` draw again, with `portal` set (design
`H.1` to `H.6`, `046-incremental-acceptance-design.md`).

Regenerate (production React, no Profiler):

```sh
timeout 600 bun --conditions liveframe:source bench/streaming.bench.ts --production --json <file>
```

The "before" row ran the same bench with `src/react/` taken from `HEAD` (`5306ec9`, the 0.4 renderer), with
`PortalProps` stubbed in `src/react/index.ts` so the fixtures load; the files were then restored. That run is
not committed.

## Inputs

- The mount tree is agent-home (679 nodes) plus one open `dialog` with one text child: 681 nodes. The
  `renderer()` fixture (`src/__tests__/fixtures/react-surface.tsx`) declares only `dialog` with
  `{ portal: true }`, so exactly one node is declared.
- Markup from `renderToString` of the same surface; `hydrateRoot` inside `flushSync`, five runs after warm-up,
  median.
- Pass 1 counts each node's first draw in a mount, pass 2 any later draw of a node already drawn.

## Gate

In every run, smoke runs and the production build included (`bench/streaming.bench.ts`):

- `createRoot`: renders equal the node count, none redrawn.
- `hydrateRoot`: renders equal the node count plus the declared nodes, and every redraw is a declared node
  given the portal.

`bench-json.test.ts` (`bench_json_reports_mount_and_focus_rows`) pins `hydrateRoot.renders` at
`createRoot.renders + 1` and `declaredRedraws` at 1, so `bun run check` holds the count too.

## Measured (indicative, load 19 to 24, wall, median of 5)

| Renderer | Mount | Renders (pass 1 + pass 2) | Wall ms | Pass 1 ms | Pass 2 ms |
| --- | --- | --- | --- | --- | --- |
| 0.4 (`HEAD`) | `createRoot` | 681 (681 + 0) | 16.2 | 16.2 | 0 |
| 0.4 (`HEAD`) | `hydrateRoot` | 1,361 (681 + 680) | 14.1 | 7.3 | 6.9 |
| Task 8 | `createRoot` | 681 (681 + 0) | 13.4 | 13.4 | 0 |
| Task 8 | `hydrateRoot` | 682 (681 + 1) | 7.9 | 6.0 | 2.3 |

The 0.4 second pass drew 680 nodes: every node but the dialog's text child, which the dialog renders only into
the portal and so first draws then. The request's figure (1,358 against 679 renders, 44.5 against 15.8 ms,
`040-bench-attempt-best.md`) was on the development build without the dialog. Task 8's pass 2 is one dialog
and its portal content, plus the commit that sets the portal; it is not gated in time.

The production run's focus-continuity budget at 1,000 host elements (0.5 ms) read exactly 0.500 ms once at
load 24 and passed at 0.30 ms on the next run. It times focus continuity, which this task does not change.
